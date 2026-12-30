import { afterEach, expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { LevelSevenBot } from '../../../src/debug/bot/levels/L7/bot';
import { loadLevel } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

/** What stands on the street at the Northgate mouth (int.street-stair, cut at hip height): handrail ends, railings, the open gate. */
const drawn: [name: string, x0: number, x1: number, z0: number, z1: number][] = [
  ['handrail', 255.35, 255.6, 14.2, 14.35],
  ['handrail', 255.35, 255.6, 15.7, 15.8],
  ['handrail', 255.35, 255.5, 16.4, 16.5],
  ['railing', 246, 258, 13, 13.1],
  ['railing', 246, 258, 18.7, 18.8],
  ['gate', 252.5, 255.5, 18.25, 18.5],
];

test('the group leaves the metro between the handrails, not through them', async () => {
  const w = (world = await loadLevel('L7', 1)),
    bot = new LevelSevenBot(w, 'complete'),
    through = new Set<string>(),
    past = new Set<number>();
  w.systems.combat!.damage.god = true;
  const group = [...w.entities.iterate()].filter(e => e.civilian?.survivor?.mode === 'follow').map(e => e.id);
  expect(group.length).toBe(24);
  for (let i = 0; i < 60 * 17; i++) {
    w.applyInput(bot.sample(), 'keyboard');
    w.update();
    for (const e of w.entities.iterate()) {
      if (!(e.civilian || e.survivor || e.companion) || e.hidden || e.health.current <= 0) continue;
      const { x, z } = e.transform;
      for (const [name, x0, x1, z0, z1] of drawn) if (x > x0 && x < x1 && z > z0 && z < z1) through.add(`${e.id} ${name}`);
      if (x < 254 && z > 13.1 && z < 18.7) past.add(e.id);
    }
  }
  expect([...through]).toEqual([]);
  expect(group.filter(id => !past.has(id))).toEqual([]);
}, 120_000);
