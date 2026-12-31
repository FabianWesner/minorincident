import { expect, test } from 'vitest';
import { Game } from '../../src/game/Game';
import { perspectiveChoice } from '../../src/game/perspectives';

type Start = (this: unknown, id: string, opts?: { checkpoint?: string }, perf?: boolean) => void;
const start = (Game.prototype as unknown as { noteLevelStart: Start }).noteLevelStart;

/** A game whose last level ended in `mode`, and the view the next start leaves her in. */
function viewAfter(mode: 'behind' | 'eyes', id: string, campaign: object | null = null, opts?: { checkpoint?: string }) {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  const perspective = perspectiveChoice(new URLSearchParams('cameras=1'), storage)!;
  perspective.choose(mode);
  start.call({ campaign, view: { view: { perspective } } }, id, opts);
  expect(perspectiveChoice(new URLSearchParams(), storage)!.mode).toBe(perspective.mode);
  return perspective.mode;
}

test('every level starts in the view from above, whichever view the last one ended in', () => {
  for (const mode of ['behind', 'eyes'] as const) for (const id of ['L1', 'L2', 'L5', 'L10']) expect(viewAfter(mode, id)).toBe('game');
  expect(viewAfter('eyes', 'L3', { levelResume: { level: 'L2' } })).toBe('game');
});

test('going on in the middle of a level keeps the view', () => {
  expect(viewAfter('behind', 'L3', { levelResume: { level: 'L3' } })).toBe('behind');
  expect(viewAfter('eyes', 'L3', null, { checkpoint: 'plaza' })).toBe('eyes');
});

test('without the extra cameras nothing changes', () => {
  expect(() => start.call({ campaign: null, view: { view: {} } }, 'L1')).not.toThrow();
});
