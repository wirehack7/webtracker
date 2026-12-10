import { describe, expect, it } from 'vitest';
import { fetchImport, importFromHash, MAX_IMPORT_BYTES } from './import-link.ts';

describe('import links', () => {
  it('reads the module address and file name from the fragment', () => {
    const url = 'https://music.example/export/module/7?_expiration=1&_hash=a%2Bb';
    expect(importFromHash(`#import=${encodeURIComponent(url)}&name=${encodeURIComponent('space debris.mod')}`)).toEqual({ url, name: 'space debris.mod' });
    expect(importFromHash(`#import=${encodeURIComponent('https://x.example/mods/a%20b.xm')}`)).toEqual({ url: 'https://x.example/mods/a%20b.xm', name: 'a b.xm' });
    expect(importFromHash(`#import=${encodeURIComponent('https://x.example/')}`)!.name).toBe('imported.xm');
  });

  it('ignores missing, broken and non-http addresses', () => {
    expect(importFromHash('')).toBeNull();
    expect(importFromHash('#song=abc')).toBeNull();
    expect(importFromHash('#import=not%20a%20url')).toBeNull();
    expect(importFromHash(`#import=${encodeURIComponent('javascript:alert(1)')}`)).toBeNull();
    expect(importFromHash(`#import=${encodeURIComponent('data:application/octet-stream,xx')}`)).toBeNull();
  });

  it('fetches without cookies and refuses errors, empty and oversized answers', async () => {
    const link = { url: 'https://x.example/a.xm', name: 'a.xm' };
    let init: RequestInit | undefined;
    const ok = (async (_url: string, options?: RequestInit) => {
      init = options;
      return new Response(new Uint8Array([1, 2, 3]));
    }) as typeof fetch;
    const file = await fetchImport(link, ok);
    expect(file.name).toBe('a.xm');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(init?.credentials).toBe('omit');
    await expect(fetchImport(link, (async () => new Response('no', { status: 403 })) as typeof fetch)).rejects.toThrow('HTTP 403');
    await expect(fetchImport(link, (async () => new Response(new Uint8Array(0))) as typeof fetch)).rejects.toThrow('empty file');
    const huge = (async () => new Response('x', { headers: { 'content-length': String(MAX_IMPORT_BYTES + 1) } })) as typeof fetch;
    await expect(fetchImport(link, huge)).rejects.toThrow('file too large');
  });
});
