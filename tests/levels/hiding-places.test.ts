/** Every authored hiding place lies on open street that is connected to where she walks. */
import { expect, test } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';
import { l2 } from '../../src/levels/L2/data';
import { l5 } from '../../src/levels/L5/data';

test.each([
  ['L2', l2.escape.hiding, 'l2-gate'],
  ['L5', l5.hiding, 'l5-ring-mia'],
] as const)('%s: residents hide on open street', async (level, { places, most }, reachedFrom) => {
  const { world, mission } = await loadMission(level, 1);
  try {
    const { nav } = world.systems.infected!,
      reach = nav.reachableFrom(nav.startCell(mission.def.anchors[reachedFrom], 0.35));
    expect(places.map(p => p.at).filter(([x, z]) => !nav.clear(x, z, 0.4) || !reach[nav.cell(x, z)])).toEqual([]);
    expect(places.length).toBeGreaterThanOrEqual(most);
    expect(most).toBeLessThanOrEqual(4);
  } finally {
    world.dispose();
  }
}, 120_000);
