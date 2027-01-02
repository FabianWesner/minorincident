import { expect, test } from 'vitest';
import { priority } from '../../../tools/filmmotion/crowd/street/priority';
import { Understudies } from '../../../tools/filmmotion/crowd/street/understudies';

/** One picture with one man in it: whether the crowd draws him. */
function picture(u: Understudies, loaded: boolean, shot?: { cut: boolean }, acting = false) {
  u.see(shot);
  u.begin();
  const film = u.gives(9, loaded, acting);
  u.end();
  expect(film).toBe(!u.plays(9));
  return u.plays(9);
}

test('whoever is not loaded is drawn by the crowd, and changes at once outside a film', () => {
  const u = new Understudies();
  expect(picture(u, false)).toBe(true);
  expect([...u.fresh()]).toEqual([9]);
  expect(picture(u, false)).toBe(true);
  expect([...u.fresh()]).toEqual([]);
  expect(picture(u, true)).toBe(false);
});

test('in a film he keeps his body until the next cut, even if nothing moved in that picture', () => {
  const u = new Understudies();
  expect(picture(u, false, { cut: true })).toBe(true);
  expect(picture(u, true, { cut: false })).toBe(true);
  u.see({ cut: true });
  expect(picture(u, true, { cut: false })).toBe(false);
});

test('a late model waits until the actor finishes, even after the cut back to play', () => {
  const u = new Understudies();
  expect(picture(u, false, { cut: true }, true)).toBe(true);
  expect(picture(u, true, { cut: true }, true)).toBe(true);
  expect(picture(u, true, undefined, true)).toBe(true);
  expect(picture(u, true)).toBe(false);
});

test('the people of the next scene are loaded before whoever stands nearer', () => {
  const near = { id: 5, transform: { x: 1, z: 0 } } as never,
    order = priority(['far', 'near', 'scene'], new Set());
  expect(order.next([near], { x: 0, z: 0 }, () => 'near', ['ready', 'scene'])).toBe('scene');
  expect(order.next([near], { x: 0, z: 0 }, () => 'near', ['ready', 'scene'])).toBe('near');
});
