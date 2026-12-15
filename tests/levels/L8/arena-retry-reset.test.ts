/** g-l8-lions (PO 2026-12-15, L8 lion arena: "after they killed me and I respawned, the male lion still had the lower health
 * bar, while the female lion, which was dead already, is now living. I think both should be fully reactivated."): a death in
 * any L8 arena restarts that arena from its engagement checkpoint with every animal at full health. */
import { expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { arenaRetry, arenaRetryIds, healArenaAnimals } from '../../../src/levels/L8/arenas/retry';
import { loadL8 } from '../../../tools/qa/acceptance/levels/L8/uat-stage';
import type { EntitySnapshot } from '../../../src/sim/world/types';

test('arena retry helpers: only the restored arena, every animal alive at the engagement at full health', () => {
  const arenas = [
    { id: 'lion', ids: [7, 8] },
    { id: 'zebra', ids: [9] },
  ];
  expect(arenaRetryIds(arenas, 'arena-lion')).toEqual([7, 8]);
  expect(arenaRetryIds(arenas, 'cleared-lion')).toEqual([]);
  expect(arenaRetryIds(arenas, 'sealed')).toEqual([]);
  const row = (id: number, current: number) => ({ id, health: { current, max: 100 } }) as EntitySnapshot;
  const rows = [row(7, 25), row(8, 60), row(9, 10), row(10, 0)];
  healArenaAnimals(rows, [7, 8, 10]);
  expect(rows.map(r => r.health.current)).toEqual([100, 100, 10, 0]);
  // The elephant yard keeps the bull's wounds (one animal: a killed bull ends the fight).
  const yard = arenaRetry([{ id: 'elephant', ids: [11] }], 'arena-elephant', () => 40);
  expect(yard.reset).toEqual([]);
  expect([...yard.wounds]).toEqual([[11, 40]]);
  expect(arenaRetry(arenas, 'arena-lion', () => 5)).toEqual({ reset: [7, 8], wounds: new Map() });
});

test('every L8 arena but the elephant yard: a wounded and a killed animal both come back at full health on the arena retry', async () => {
  const w = await loadL8(1);
  try {
    const mission = w.systems.missions!,
      zoo = l8Of(mission)!;
    for (const arena of zoo.state.arenas) {
      const animals = arena.ids.map(id => w.entities.get(id)!);
      // As at the engagement: one animal already wounded (shot before the fight started).
      animals[0].health.current = Math.round(animals[0].health.max * 0.8);
      mission.checkpoint(`arena-${arena.id}`);
      // The failed attempt: the first animal at a quarter of its health, the last one killed.
      animals[0].health.current = Math.round(animals[0].health.max * 0.25);
      if (animals.length > 1) animals.at(-1)!.health.current = 0;
      mission.restore(`arena-${arena.id}`);
      const hp = arena.ids.map(id => w.entities.get(id)!.health);
      if (arena.id === 'elephant') {
        expect(hp[0].current, 'the elephant retry keeps the bull wounds').toBe(Math.round(hp[0].max * 0.25));
        continue;
      }
      expect(
        hp.map(h => h.current),
        `${arena.id}: every animal back at full health`,
      ).toEqual(hp.map(h => h.max));
    }
  } finally {
    w.dispose();
  }
}, 120_000);
