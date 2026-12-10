/**
 * Editing with a real keyboard in a real browser, checked against the file the page saves:
 * what unit tests do with synthetic key events on happy-dom, done here the way a person does it.
 */
import { NOTE_KEY_OFF } from '@webtracker/engine';
import { cellOf, cursor, expect, press, savedSong, shownCell, test } from './fixtures.ts';

test.beforeEach(async ({ tracker: { page } }) => {
  // Edit mode on, cursor on the first row of the first channel.
  await page.locator('#rec').click();
  await expect(page.locator('#rec')).toHaveAttribute('aria-pressed', 'true');
});

test('typed notes, instruments, volumes and effects end up in the saved XM', async ({ tracker: { page } }) => {
  // On the FT2 layout Q, W, E are C, D, E in the current octave (5); each entry steps one row down.
  await press(page, 'KeyQ', 'KeyW', 'KeyE');
  await expect(shownCell(page, 0, 0)).toContainText('C-501');
  await expect(shownCell(page, 2, 0)).toContainText('E-501');
  expect(await cursor(page)).toEqual([3, 0]);
  // A key-off, then instrument 2, volume 30 (0x40 in the file) and effect C20 on the same row.
  await press(page, 'Digit1', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'Digit2', 'ArrowUp', 'ArrowRight', 'Digit3', 'ArrowUp');
  await press(page, 'ArrowRight', 'ArrowRight', 'KeyC', 'ArrowUp', 'ArrowRight', 'Digit2', 'ArrowUp', 'ArrowRight', 'Digit0');

  const song = await savedSong(page);
  expect(cellOf(song, 0, 0)).toMatchObject({ note: 61, instrument: 1 });
  expect(cellOf(song, 1, 0).note).toBe(63);
  expect(cellOf(song, 2, 0).note).toBe(65);
  expect(cellOf(song, 3, 0)).toEqual({ note: NOTE_KEY_OFF, instrument: 2, volume: 0x40, effect: 0xc, param: 0x20 });
});

test('undo and redo walk back and forth through the edits', async ({ tracker: { page } }) => {
  // C, F, G.
  await press(page, 'KeyQ', 'KeyR', 'KeyT');
  await expect(shownCell(page, 2, 0)).toContainText('G-5');
  await press(page, 'Control+KeyZ', 'Control+KeyZ');
  await expect(page.locator('#status')).toContainText('Undo');
  await expect(shownCell(page, 1, 0)).not.toContainText('F-5');
  await expect(shownCell(page, 2, 0)).not.toContainText('G-5');
  await expect(shownCell(page, 0, 0)).toContainText('C-5');
  await press(page, 'Control+Shift+KeyZ');
  await expect(shownCell(page, 1, 0)).toContainText('F-5');

  const song = await savedSong(page);
  expect([0, 1, 2].map((row) => cellOf(song, row, 0).note)).toEqual([61, 66, 0]);
});

test('copy, paste and transpose a block with Ctrl and Alt', async ({ tracker: { page } }) => {
  await press(page, 'KeyQ', 'KeyE', 'KeyT', 'Home');
  // Select the three rows, copy, and paste them into the next channel.
  await press(page, 'Shift+ArrowDown', 'Shift+ArrowDown', 'Control+KeyC');
  await expect(page.locator('#status')).toHaveText('Copied 3 rows × 1 channels.');
  await press(page, 'Escape', 'Home', 'Tab', 'Control+KeyV');
  await expect(shownCell(page, 2, 1)).toContainText('G-5');
  // Alt+Up raises the selection (here the whole pattern after Ctrl+A) by a semitone.
  await press(page, 'Control+KeyA', 'Alt+ArrowUp');
  await expect(shownCell(page, 0, 0)).toContainText('C#5');

  const song = await savedSong(page);
  for (const channel of [0, 1]) expect([0, 1, 2].map((row) => cellOf(song, row, channel).note)).toEqual([62, 66, 69]);
});

test('title, pattern length and order list changes are saved', async ({ tracker: { page } }) => {
  await page.locator('#title').fill('End to end');
  await page.locator('#title').press('Enter');
  await press(page, 'KeyQ');
  // Pattern 00 is 48 rows long; a second position plays a new pattern 01 with one note.
  await page.locator('#len-dec').click({ modifiers: ['Shift'] });
  await expect(page.locator('#pattern-len')).toHaveText('48');
  await page.locator('#order-ins').click();
  await page.locator('#order-inc').click();
  await expect(page.locator('#pattern-no')).toHaveText('01');
  await press(page, 'Home', 'KeyW');

  const song = await savedSong(page);
  expect(song.title).toBe('End to end');
  expect(song.orders).toEqual([0, 1]);
  expect(song.patterns[0]!.rows).toBe(48);
  expect(cellOf(song, 0, 0, 0).note).toBe(61);
  expect(cellOf(song, 0, 0, 1).note).toBe(63);
});
