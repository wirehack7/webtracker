/**
 * Shared helpers for the end-to-end tests: a `tracker` page that fails the test on any
 * page error or console error, and ways to read what the page saves.
 */
import { expect, test as base, type Browser, type Page } from '@playwright/test';
import { loadModule } from '@webtracker/formats';
import { readCell, type Cell, type Song } from '@webtracker/engine';

export { expect };

export interface Tracker {
  page: Page;
  /** Page errors and console errors so far. */
  errors: string[];
}

/** Opens the tracker in a fresh browser context and waits until it is ready. */
export async function openTracker(browser: Browser, path = '/', options: Parameters<Browser['newContext']>[0] = {}): Promise<Tracker & { close(): Promise<void> }> {
  const context = await browser.newContext({ ...options });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(path);
  await page.waitForSelector('#pattern-no');
  return { page, errors, close: () => context.close() };
}

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

export const test = base.extend<{ tracker: Tracker }>({
  tracker: async ({ page }, use) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await page.waitForSelector('#pattern-no');
    await use({ page, errors });
    expect(errors, 'page errors and console errors').toEqual([]);
  },
});

/** Clicks a control by script, so it works whether or not its dialog or menu is open. */
export async function clickById(page: Page, id: string): Promise<void> {
  await page.evaluate((selector) => document.querySelector<HTMLElement>(selector)!.click(), `#${id}`);
}

/** Runs `action` and returns the file it downloads. */
export async function download(page: Page, action: () => Promise<unknown>, timeout = 30_000): Promise<{ name: string; bytes: Buffer }> {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout }), action()]);
  expect(await file.failure()).toBeNull();
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
  return { name: file.suggestedFilename(), bytes: Buffer.concat(chunks) };
}

/** The song as the page saves it with Save XM, loaded back with the same loader the app uses. */
export async function savedSong(page: Page): Promise<Song> {
  const file = await download(page, () => clickById(page, 'save-xm'));
  return loadModule(toArrayBuffer(file.bytes), file.name);
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** A cell of the song's first pattern in the order list, or of `pattern`. */
export function cellOf(song: Song, row: number, channel: number, pattern = song.orders[0] ?? 0): Cell {
  return readCell(song, song.patterns[pattern]!, row, channel);
}

/** The text of a pattern cell as the page shows it. */
export function shownCell(page: Page, row: number, channel: number) {
  return page.locator(`#pattern .r[data-row="${row}"] .c[data-channel="${channel}"]`);
}

/** The cursor as [row, channel]. */
export async function cursor(page: Page): Promise<[number, number]> {
  return page.evaluate(() => {
    const at = document.querySelector<HTMLElement>('#pattern .c.at')!;
    return [Number(at.closest<HTMLElement>('.r')!.dataset.row), Number(at.dataset.channel)] as [number, number];
  });
}

/** Presses the keys one after another. */
export async function press(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await page.keyboard.press(key);
}
