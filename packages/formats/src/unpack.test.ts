import { deflateRawSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadModule } from './index.ts';
import { inflateRaw } from './inflate.ts';
import { unpackModule } from './unpack.ts';
import { createZip } from './zip.ts';
import { buildMod, packMmcmp, packPp20, squareWave } from './test-builders.ts';

const mod = new Uint8Array(
  buildMod({
    title: 'packed',
    samples: [{ data: squareWave(256), volume: 48 }],
    patterns: [[[{ note: 24, ins: 1, eff: 0xc, param: 0x20 }]]],
    orders: [0],
  }),
);

/** Mixed test data: runs, repeats, noise and the byte values that need escapes. */
function sampleData(length: number): Uint8Array {
  let seed = 1;
  return Uint8Array.from({ length }, (_, i) => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    if (i % 300 < 100) return i % 7;
    if (i % 300 < 200) return seed >>> 24;
    return 0xf0 + (i % 16);
  });
}

/** A ZIP with one deflated entry, as written by common archivers. */
function deflatedZip(name: string, data: Uint8Array): Uint8Array {
  const stored = createZip([{ name, data }]);
  const packed = deflateRawSync(data);
  const nameLength = new TextEncoder().encode(name).length;
  const out = new Uint8Array(stored.length - data.length + packed.length);
  out.set(stored.subarray(0, 30 + nameLength));
  out.set(packed, 30 + nameLength);
  out.set(stored.subarray(30 + nameLength + data.length), 30 + nameLength + packed.length);
  const v = new DataView(out.buffer);
  const central = 30 + nameLength + packed.length;
  for (const [o, method] of [
    [8, 8],
    [central + 10, 8],
  ] as const)
    v.setUint16(o, method, true);
  v.setUint32(18, packed.length, true);
  v.setUint32(central + 20, packed.length, true);
  v.setUint32(out.length - 6, central, true);
  return out;
}

describe('inflate', () => {
  it('matches zlib for stored, fixed and dynamic blocks', () => {
    const data = sampleData(70000);
    for (const level of [0, 1, 9]) expect(inflateRaw(deflateRawSync(data, { level }))).toEqual(data);
    expect(inflateRaw(deflateRawSync(new Uint8Array(0)))).toEqual(new Uint8Array(0));
  });

  it('rejects truncated data', () => {
    const packed = deflateRawSync(sampleData(5000));
    expect(() => inflateRaw(packed.subarray(0, packed.length >> 1))).toThrow();
  });
});

describe('module containers', () => {
  it('loads gzip-packed modules and keeps the stored name', () => {
    const unpacked = unpackModule(gzipSync(mod), 'song.mdgz');
    expect(unpacked.containers).toEqual(['gzip']);
    expect(unpacked.fileName).toBe('song.mod');
    expect(unpacked.bytes).toEqual(mod);
    expect(loadModule(gzipSync(mod).buffer as ArrayBuffer, 'song.mod.gz').title).toBe('packed');
  });

  it('picks the module from a ZIP archive', () => {
    const zip = createZip([
      { name: 'readme.txt', data: new Uint8Array(5000) },
      { name: 'music/tune.mod', data: mod },
    ]);
    const unpacked = unpackModule(zip, 'tune.mdz');
    expect(unpacked.fileName).toBe('tune.mod');
    expect(unpacked.bytes).toEqual(mod);
    const deflated = deflatedZip('tune.mod', mod);
    expect(unpackModule(deflated).bytes).toEqual(mod);
    expect(loadModule(deflated.slice().buffer, 'tune.zip').instruments[0]!.samples[0]!.volume).toBe(48);
  });

  it('unpacks MMCMP in 8 and 16 bits', () => {
    const data = sampleData(4000);
    expect(unpackModule(packMmcmp(data)).bytes).toEqual(data);
    expect(unpackModule(packMmcmp(data, true)).bytes).toEqual(data);
    expect(loadModule(packMmcmp(mod).slice().buffer).formatName).toMatch(/\(MMCMP\)$/);
  });

  it('unpacks PowerPacker data', () => {
    const data = sampleData(3000);
    const packed = packPp20(data);
    expect(packed.length).toBeLessThan(data.length);
    expect(unpackModule(packed).containers).toEqual(['PowerPacker']);
    expect(unpackModule(packed).bytes).toEqual(data);
    expect(loadModule(packPp20(mod).slice().buffer, 'tune.mod').title).toBe('packed');
  });

  it('unpacks nested containers', () => {
    const unpacked = unpackModule(createZip([{ name: 'tune.mod', data: packMmcmp(mod) }]));
    expect(unpacked.containers).toEqual(['ZIP', 'MMCMP']);
    expect(unpacked.bytes).toEqual(mod);
  });

  it('leaves plain modules alone', () => {
    const unpacked = unpackModule(mod, 'tune.mod');
    expect(unpacked.containers).toEqual([]);
    expect(unpacked.bytes).toBe(mod);
  });
});

describe('UMX packages', () => {
  it('finds the module after the package header', () => {
    const header = new Uint8Array(200);
    header.set([0xc1, 0x83, 0x2a, 0x9e]);
    const umx = new Uint8Array(header.length + mod.length + 50);
    umx.set(header);
    umx.set(mod, header.length);
    const unpacked = unpackModule(umx, 'Mech8.umx');
    expect(unpacked.containers).toEqual(['UMX']);
    expect(unpacked.fileName).toBe('Mech8.mod');
    expect(unpacked.bytes.subarray(0, mod.length)).toEqual(mod);
    expect(loadModule(umx.slice().buffer, 'Mech8.umx').formatName).toMatch(/\(UMX\)$/);
  });
});

describe('damaged and unusual containers', () => {
  it('says what is wrong with a broken ZIP', () => {
    const zip = createZip([{ name: 'tune.mod', data: mod }]);
    // No end of central directory.
    expect(() => unpackModule(zip.subarray(0, zip.length - 22), 'broken.zip')).toThrow('broken.zip: no ZIP directory found');
    // An archive with only a folder in it.
    expect(() => unpackModule(createZip([{ name: 'music/', data: new Uint8Array(0) }]), 'empty.zip')).toThrow('empty.zip: the archive is empty');
    // The local header the directory points to is gone.
    const moved = zip.slice();
    moved[0] = 0;
    moved[1] = 0;
    const v = new DataView(moved.buffer);
    v.setUint32(0, 0x04034b50, true);
    const central = v.getUint32(moved.length - 6, true);
    v.setUint32(central + 42, 7, true);
    expect(() => unpackModule(moved)).toThrow('tune.mod: damaged ZIP entry');
    // A compression method other than stored and deflate.
    const bzip = zip.slice();
    new DataView(bzip.buffer).setUint16(central + 10, 12, true);
    expect(() => unpackModule(bzip)).toThrow('tune.mod: unsupported ZIP compression method 12');
  });

  it('takes the largest file from a ZIP without a module name', () => {
    const zip = createZip([
      { name: 'small.bin', data: new Uint8Array(10) },
      { name: 'big.bin', data: mod },
    ]);
    const unpacked = unpackModule(zip);
    expect(unpacked.fileName).toBe('big.bin');
    expect(unpacked.bytes).toEqual(mod);
  });

  it('reads every gzip header field and names the module after the packed file', () => {
    const plain = gzipSync(mod);
    // FEXTRA (4), FNAME (8), FCOMMENT (16) and FHCRC (2), with a path in the stored name.
    const extra = [4, 0, 1, 2, 3, 4];
    const name = [...new TextEncoder().encode('dir\\inner.xm'), 0];
    const comment = [...new TextEncoder().encode('hello'), 0];
    const head = [...plain.subarray(0, 10)];
    head[3] = 4 | 8 | 16 | 2;
    const full = new Uint8Array([...head, ...extra, ...name, ...comment, 0xaa, 0xbb, ...plain.subarray(10)]);
    expect(unpackModule(full, 'x.gz')).toMatchObject({ fileName: 'inner.xm', bytes: mod });
    // Without a stored name the packed file's name says what is inside.
    expect(unpackModule(plain, 'tune.xmgz').fileName).toBe('tune.xm');
    expect(unpackModule(plain, 'tune.mod.gz').fileName).toBe('tune.mod');
    expect(unpackModule(plain, 'tune.bin').fileName).toBe('tune.bin');
    expect(unpackModule(plain, 'noextension').fileName).toBe('noextension');
  });

  it('finds XM, IT and S3M modules in a UMX package, and says when there is none', () => {
    const wrap = (inner: Uint8Array) => {
      const umx = new Uint8Array(100 + inner.length);
      umx.set([0xc1, 0x83, 0x2a, 0x9e]);
      umx.set(inner, 100);
      return umx;
    };
    const xm = new TextEncoder().encode('Extended Module: test');
    expect(unpackModule(wrap(xm), 'Song.umx')).toMatchObject({ fileName: 'Song.xm', containers: ['UMX'] });
    expect(unpackModule(wrap(new TextEncoder().encode('IMPM...')), '').fileName).toBe('music.it');
    const s3m = new Uint8Array(60);
    s3m.set(new TextEncoder().encode('SCRM'), 44);
    expect(unpackModule(wrap(s3m), 'a.umx').fileName).toBe('a.s3m');
    expect(() => unpackModule(wrap(new Uint8Array(64)))).toThrow('No module found in the UMX package');
  });

  it('does not take short or odd data for a container', () => {
    expect(unpackModule(new Uint8Array([0x50, 0x4b, 3, 4])).containers).toEqual([]);
    const pp = new TextEncoder().encode('PP20\x09\x0a\x0b\x0c....');
    expect(unpackModule(pp.subarray(0, 11)).containers).toEqual([]);
    const badEfficiency = pp.slice();
    badEfficiency[4] = 3;
    expect(unpackModule(badEfficiency).containers).toEqual([]);
  });
});
