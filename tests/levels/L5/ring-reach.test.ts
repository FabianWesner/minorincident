/** PO 12-16 ("the third one is impossible to find"): after the building-collision bake every survivor's rescue ring must stay on
 * open street connected to the rest of the level. The hiding places themselves are inside solids by design (cover 'inside'/'behind'). */
import { afterAll, expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l5Survivors } from '../../../src/levels/L5/data';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

let world: SimWorld | undefined;
afterAll(() => world?.dispose());

test('every L5 rescue ring is clear and connected to the first survivor', async () => {
  const loaded = await loadMission('L5', 1);
  world = loaded.world;
  const nav = world.systems.infected!.nav,
    anchors = loaded.mission.def.anchors;
  const reach = nav.reachableFrom(nav.startCell(anchors['l5-ring-mia'], 0.35));
  for (const s of l5Survivors) {
    const ring = anchors[`l5-ring-${s.key}`];
    const cell = nav.cell(ring.x, ring.z);
    expect({ key: s.key, clear: nav.clear(ring.x, ring.z, 0.35), connected: cell >= 0 && !!reach[cell] }).toEqual({
      key: s.key,
      clear: true,
      connected: true,
    });
    expect(world.trapRescue?.reachable(ring.x, ring.z) ?? true).toBe(true);
  }
}, 120_000);
