/**
 * A jam between two browsers over a real WebRTC connection (on this machine, so no STUN
 * server is needed): the invite link, the answer code, and edits going both ways.
 */
import { expect, openTracker, press, savedSong, cellOf, shownCell, test } from './fixtures.ts';

test('two browsers jam on one song over WebRTC', async ({ browser, baseURL }) => {
  const host = await openTracker(browser, '/', { baseURL: baseURL! });
  const guest = await openTracker(browser, '/', { baseURL: baseURL! });
  try {
    const { page: a } = host;
    const { page: b } = guest;
    await a.locator('#title').fill('Jam song');
    await a.locator('#title').press('Enter');

    await a.locator('#jam-open').click();
    await a.locator('#jam-name').fill('Ann');
    await a.locator('#jam-host').click();
    await expect(a.locator('#status')).toHaveText('Jam started.');
    await a.locator('#jam-invite').click();
    await expect(a.locator('#jam-invite-url')).toHaveValue(/#jam=/, { timeout: 20_000 });
    const invite = new URL(await a.locator('#jam-invite-url').inputValue());

    await b.goto(invite.pathname + invite.hash);
    await expect(b.locator('#jam-dialog')).toBeVisible();
    await b.locator('#jam-name').fill('Bob');
    await b.locator('#jam-join').click();
    await expect(b.locator('#jam-answer-out')).not.toHaveValue('', { timeout: 20_000 });
    const answer = await b.locator('#jam-answer-out').inputValue();

    await a.locator('#jam-answer').fill(answer);
    await a.locator('#jam-connect').click();
    await expect(a.locator('#jam-people li')).toHaveText(['Ann (you)', 'Bob'], { timeout: 20_000 });
    await expect(b.locator('#jam-people li')).toHaveText(['Ann (host)', 'Bob (you)']);
    // The guest got the host's song.
    await expect(b.locator('#title')).toHaveValue('Jam song');

    // A note from each side shows up on the other.
    await a.keyboard.press('Escape');
    await b.keyboard.press('Escape');
    await a.locator('#rec').click();
    await press(a, 'KeyQ');
    await expect(shownCell(b, 0, 0)).toContainText('C-5');
    await b.locator('#rec').click();
    await press(b, 'Tab', 'ArrowDown', 'ArrowDown', 'KeyE');
    await expect(shownCell(a, 2, 1)).toContainText('E-5');

    // Both end with the same song.
    const [songA, songB] = [await savedSong(a), await savedSong(b)];
    expect(cellOf(songA, 0, 0).note).toBe(61);
    expect(cellOf(songA, 2, 1).note).toBe(65);
    expect(songB.patterns[0]!.data).toEqual(songA.patterns[0]!.data);

    // The guest leaving is noticed by the host.
    await b.locator('#jam-open').click();
    await b.locator('#jam-leave').click();
    await expect(b.locator('#status')).toHaveText('You left the jam. The song stays here.');
    await expect(a.locator('#jam-people li')).toHaveText(['Ann (you)'], { timeout: 20_000 });
    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  } finally {
    await host.close();
    await guest.close();
  }
});
