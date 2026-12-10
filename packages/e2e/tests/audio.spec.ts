/**
 * Sound from the real browser: the audio export matches the reference render in Node, and the
 * AudioWorklet plays in time.
 */
import { renderSong } from '@webtracker/engine';
import { clickById, cursor, download, expect, savedSong, test } from './fixtures.ts';

/** The channels of a 32-bit float WAV file. */
function readFloatWav(bytes: Buffer): { sampleRate: number; left: Float32Array; right: Float32Array } {
  expect(bytes.toString('latin1', 0, 4)).toBe('RIFF');
  let offset = 12;
  let sampleRate = 0;
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('latin1', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      expect(bytes.readUInt16LE(body)).toBe(3); // IEEE float
      expect(bytes.readUInt16LE(body + 2)).toBe(2);
      sampleRate = bytes.readUInt32LE(body + 4);
    }
    if (id === 'data') {
      const frames = size / 8;
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        left[i] = bytes.readFloatLE(body + i * 8);
        right[i] = bytes.readFloatLE(body + i * 8 + 4);
      }
      return { sampleRate, left, right };
    }
    offset = body + size + (size & 1);
  }
  throw new Error('no data chunk');
}

async function openDemoSong(page: import('@playwright/test').Page): Promise<void> {
  await clickById(page, 'songs-open');
  await page.locator('#library-list li').first().dblclick();
  await page.waitForFunction(() => document.querySelectorAll('#orders li').length > 7);
  await page.evaluate(() => document.querySelector<HTMLDialogElement>('#songs-dialog')?.close());
}

test('the WAV export of the demo song is the reference render', async ({ tracker: { page } }) => {
  test.slow();
  await openDemoSong(page);
  const song = await savedSong(page);
  await page.locator('#save').click();
  await page.locator('#export-format').selectOption('wav:float32');
  await page.locator('#export-rate').selectOption('48000');
  const file = await download(page, () => clickById(page, 'export-go'), 120_000);
  expect(file.name).toMatch(/\.wav$/);
  const exported = readFloatWav(file.bytes);
  expect(exported.sampleRate).toBe(48000);

  // The same engine in Node, with the mixer settings a new browser starts with.
  const reference = renderSong(song, { sampleRate: 48000 });
  expect(exported.left.length).toBe(reference.left.length);
  expect(exported.left.length / 48000).toBeGreaterThan(30);
  let peak = 0;
  let worst = 0;
  for (const [ours, ref] of [
    [exported.left, reference.left],
    [exported.right, reference.right],
  ] as const) {
    for (let i = 0; i < ref.length; i++) {
      peak = Math.max(peak, Math.abs(ref[i]!));
      worst = Math.max(worst, Math.abs(ours[i]! - ref[i]!));
    }
  }
  expect(peak).toBeGreaterThan(0.1);
  // Other JavaScript engines may round Math functions differently in the last bit.
  expect(worst).toBeLessThan(1e-4);
});

test('stems export one file per channel that plays, plus the mix', async ({ tracker: { page } }) => {
  test.slow();
  await openDemoSong(page);
  await page.locator('#save').click();
  await page.locator('#export-format').selectOption('flac:16');
  await page.locator('#export-what').selectOption('stems');
  const file = await download(page, () => clickById(page, 'export-go'), 120_000);
  expect(file.name).toMatch(/ stems\.zip$/);
  expect(file.bytes.toString('latin1', 0, 4)).toBe('PK\x03\x04');
  const names = [...file.bytes.toString('latin1').matchAll(/PK\x01\x02[\s\S]{42}([^\0]*?\.flac)/g)].map((m) => m[1]);
  expect(names.filter((n) => / - channel \d\d\.flac$/.test(n!)).length).toBeGreaterThan(2);
  expect(names.some((n) => !/ - channel /.test(n!))).toBe(true);
});

test('live playback in the AudioWorklet keeps tempo @audio-clock', async ({ tracker: { page } }) => {
  // A new song plays at speed 6 and 125 BPM: a row every 6 × 2.5 / 125 s = 0.12 s.
  await page.locator('#play-song').click();
  await expect(page.locator('#status')).toContainText('Audio running');
  await expect(page.locator('#bar-play')).toHaveAttribute('aria-pressed', 'true');
  const start = await page.evaluate(() => performance.now());
  const [startRow] = await cursor(page);
  await page.waitForTimeout(3000);
  const [endRow] = await cursor(page);
  const seconds = ((await page.evaluate(() => performance.now())) - start) / 1000;
  await page.locator('#stop').click();
  await expect(page.locator('#bar-play')).toHaveAttribute('aria-pressed', 'false');
  // 64 rows take 7.68 s, so 3 s stay within the pattern. Allow for the output latency and
  // for when the page last heard of a row.
  const rows = endRow - startRow;
  expect(rows).toBeGreaterThanOrEqual(Math.floor(seconds / 0.12) - 4);
  expect(rows).toBeLessThanOrEqual(Math.ceil(seconds / 0.12) + 2);
});
