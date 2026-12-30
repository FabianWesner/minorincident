import { expect, it } from 'vitest';
import { expected, horizon, split } from '../../../tools/filmmotion/crowd/street/horizon';
import times from '../../../tools/filmmotion/crowd/street/opening.json' with { type: 'json' };
import { priority } from '../../../tools/filmmotion/crowd/street/priority';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const actor = (x: number, archetype: string) => ({ transform: { x, z: 0 }, archetype }) as EntitySnapshot;
const name = (actor: EntitySnapshot) => actor.archetype;
const center = { x: 0, z: 0 };

it('includes the last opening tick, companions and the shadow margin even at a checkpoint', () => {
  const close = actor(32, 'close');
  const companion = { ...actor(90, 'friend'), companion: {} } as EntitySnapshot;
  const times = horizon('L1', [close, companion], center, name)!;
  times.set('last', 1200);
  times.set('later', 1201);
  const cast = ['heroine', 'close', 'friend', 'last', 'later', 'unseen', ...expected('L1')];
  const order = split(cast, times);
  expect(order.later).toEqual(['later', 'unseen']);
  expect(order.first).toContain('heroine');
  expect(order.first.length + order.later.length).toBe(cast.length);
  expect(horizon('unknown', [], center, name)).toBeUndefined();
});

it('promotes the closest body, records the wait, and retains the remaining arrival order', () => {
  const ready = new Set(['already']);
  const order = priority(['due', 'later', 'closest'], ready);
  const next = order.next([actor(1, 'already'), actor(42, 'later'), actor(35, 'closest')], center, name);
  expect(next).toBe('closest');
  expect(ready.has(next)).toBe(false);
  order.complete(next);
  expect(order.admitted(next)).toBe(true);
  expect(order.jumps[0].wait).toBeGreaterThanOrEqual(0);
  expect(order.next([], center, name)).toBe('due');
  expect(order.next([], center, name)).toBe('later');
});

it('keeps the forecast ahead of the measured clustered arrivals at two seconds per body', () => {
  for (const table of Object.values(times)) {
    const due = new Map(Object.entries(table));
    const { later } = split([...due.keys()], due);
    for (const [i, file] of later.entries()) expect((i + 1) * 120).toBeLessThan(due.get(file)!);
  }
});
