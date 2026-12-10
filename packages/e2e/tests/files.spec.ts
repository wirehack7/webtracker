/**
 * Opening every supported format through the real file picker, saving MOD back, share links
 * between two browsers and the autosave in the browser's real IndexedDB.
 */
import { createSong, NOTE_NONE, writeCell } from '@webtracker/engine';
import { createZip, loadMod, saveMod, saveXm } from '@webtracker/formats';
import { build669, buildIt, buildMod, buildMtm, buildOkt, buildS3m, buildXm, squareWave } from '@webtracker/formats/test-builders.ts';
import { cellOf, clickById, download, expect, openTracker, press, savedSong, shownCell, test, toArrayBuffer } from './fixtures.ts';

const wave = squareWave(64);
const modBytes = () =>
  new Uint8Array(
    buildMod({
      title: 'Amiga test',
      samples: [{ data: wave, volume: 64, loopStart: 0, loopLength: 64 }],
      patterns: [[[{ note: 25, ins: 1 }]]],
      orders: [0],
    }),
  );

/**
 * One module per format, each with a note and its instrument on the first row of channel 1
 * (669 and Oktalyzer count instruments from 0 in the file).
 */
const formats: { file: string; bytes: () => Uint8Array; format: RegExp }[] = [
  { file: 'test.mod', bytes: modBytes, format: /MOD|ProTracker/ },
  {
    file: 'test.xm',
    bytes: () =>
      new Uint8Array(
        buildXm({
          title: 'XM test',
          channels: 4,
          orders: [0],
          patterns: [{ rows: 64, cells: [[{ note: 49, ins: 1 }]] }],
          instruments: [{ samples: [{ data: wave, loop: 'forward' }] }],
        }),
      ),
    format: /XM/,
  },
  {
    file: 'test.s3m',
    bytes: () => new Uint8Array(buildS3m({ title: 'S3M test', samples: [{ data: wave, loopEnd: 64 }], patterns: [[[{ note: 0x40, ins: 1 }]]], orders: [0] })),
    format: /S3M|Scream/,
  },
  {
    file: 'test.it',
    bytes: () => new Uint8Array(buildIt({ title: 'IT test', samples: [{ data: wave, loop: [0, 64] }], patterns: [{ cells: [[{ note: 60, ins: 1 }]] }], orders: [0] })),
    format: /IT|Impulse/,
  },
  {
    file: 'test.mtm',
    bytes: () => new Uint8Array(buildMtm({ samples: [{ data: wave, loop: [0, 64] }], patterns: [[[{ note: 24, ins: 1 }]]], orders: [0] })),
    format: /MTM|MultiTracker/,
  },
  {
    file: 'test.669',
    bytes: () => new Uint8Array(build669({ samples: [{ data: wave, loop: [0, 64] }], patterns: [{ cells: [[{ note: 24, ins: 0 }]] }], orders: [0] })),
    format: /669/,
  },
  {
    file: 'test.okt',
    bytes: () => new Uint8Array(buildOkt({ samples: [{ data: wave, loop: [0, 64] }], patterns: [{ cells: [[{ note: 13, ins: 0 }]] }], orders: [0] })),
    format: /Oktalyzer|OKT/,
  },
  {
    file: 'test.zip',
    bytes: () => createZip([{ name: 'inside.mod', data: modBytes() }]),
    format: /ZIP/,
  },
];

for (const { file, bytes, format } of formats) {
  test(`opens ${file} from the file picker`, async ({ tracker: { page } }) => {
    await page.locator('#file').setInputFiles({ name: file, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes()) });
    await expect(page.locator('#status')).toHaveText(new RegExp(`^${file.replace('.', '\\.')}: `));
    await expect(page.locator('#status')).toHaveText(format);
    await expect(shownCell(page, 0, 0)).not.toHaveText(/^\.\.\./);

    const song = await savedSong(page);
    const cell = cellOf(song, 0, 0);
    expect(cell.note).not.toBe(NOTE_NONE);
    expect(cell.instrument).toBe(1);
    const sample = song.instruments[0]!.samples[0]!;
    expect(sample.data.length).toBeGreaterThan(0);
    expect(sample.data.some((v) => v !== 0)).toBe(true);
  });
}

test('a file that is no module explains itself in a dialog', async ({ tracker: { page } }) => {
  await page.locator('#file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a module at all') });
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('notes.txt');
  await dialog.getByRole('button').first().click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('a loaded MOD saves back as a MOD with the same notes and sample', async ({ tracker: { page } }) => {
  const original = loadMod(toArrayBuffer(modBytes()));
  await page.locator('#file').setInputFiles({ name: 'amiga.mod', mimeType: 'application/octet-stream', buffer: Buffer.from(modBytes()) });
  await expect(page.locator('#status')).toHaveText(/^amiga\.mod: /);
  const file = await download(page, () => clickById(page, 'save-mod'));
  expect(file.name).toMatch(/\.mod$/);
  const back = loadMod(toArrayBuffer(file.bytes));
  expect(back.title).toBe(original.title);
  expect(cellOf(back, 0, 0)).toEqual(cellOf(original, 0, 0));
  expect([...back.instruments[0]!.samples[0]!.data]).toEqual([...original.instruments[0]!.samples[0]!.data]);
});

test('a share link opens the same song in another browser', async ({ tracker: { page }, browser }) => {
  const song = createSong();
  song.title = 'Shared song';
  writeCell(song, song.patterns[0]!, 0, 2, { note: 50, instrument: 1 });
  writeCell(song, song.patterns[0]!, 8, 3, { note: 57, instrument: 2, effect: 0xc, param: 0x30 });
  await page.locator('#file').setInputFiles({ name: 'shared.xm', mimeType: 'application/octet-stream', buffer: Buffer.from(saveXm(song)) });
  await expect(page.locator('#title')).toHaveValue('Shared song');

  await clickById(page, 'share-open');
  await expect(page.locator('#share-url')).toHaveValue(/#song=/);
  const link = await page.locator('#share-url').inputValue();

  const other = await openTracker(browser, link.replace(/^https?:\/\/[^/]+/, ''), { baseURL: new URL(page.url()).origin });
  try {
    await expect(other.page.locator('#status')).toHaveText('Opened the shared song Shared song.');
    const opened = await savedSong(other.page);
    expect(cellOf(opened, 0, 2)).toMatchObject({ note: 50, instrument: 1 });
    expect(cellOf(opened, 8, 3)).toMatchObject({ note: 57, instrument: 2, effect: 0xc, param: 0x30 });
    expect(other.errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('the song is still there after a reload (autosave in IndexedDB)', async ({ tracker: { page } }) => {
  await page.locator('#title').fill('Kept');
  await page.locator('#title').press('Enter');
  await page.locator('#rec').click();
  await press(page, 'KeyQ', 'KeyW');
  // Autosave waits two seconds after the last edit.
  await page.waitForTimeout(3000);
  await page.reload();
  await page.waitForSelector('#pattern-no');
  await expect(page.locator('#title')).toHaveValue('Kept');
  await expect(page.locator('#status')).toHaveText(/^Restored Kept from /);
  await expect(shownCell(page, 1, 0)).toContainText('D-5');
});
