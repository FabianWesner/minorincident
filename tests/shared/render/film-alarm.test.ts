import { expect, it } from 'vitest';
import { startled } from '../../../tools/filmmotion/crowd/street/startled';
import { peace } from '../../../tools/filmmotion/life/moods';
import type { One } from '../../../tools/filmmotion/crowd/street/moves';
import type { Rest } from '../../../tools/filmmotion/core/repose';

function listener(age: number, courage: number, wits: number, x = 4, bell = false) {
  const mood = peace();
  const o = { mood, e: { transform: { x, y: 1, z: 0 } } } as One;
  const r = { nature: { courage, wits, expression: 0.8 }, does: 'talk' } as Rest;
  startled(o, r, { bell, age, source: { x: 0, z: 0 } });
  return { mood, action: r.does };
}

it('interrupts a conversation in earshot with a character-dependent delay', () => {
  expect(listener(10, 0.8, 1).action).toBe('glance');
  expect(listener(10, 0.8, 1, 4, true).action).toBe('hug');
  expect(listener(10, 0.8, 0).action).toBe('talk');
  expect(listener(32, 0.2, 0).action).toBe('hug');
  expect(listener(32, 0.2, 0).mood.cower).toBeGreaterThan(listener(32, 0.8, 0).mood.cower);
  expect(listener(32, 0.2, 0, 60).action).toBe('talk');
  expect(listener(180, 0.2, 0).action).toBe('talk');
});
