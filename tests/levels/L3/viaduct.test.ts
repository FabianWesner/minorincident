import { expect, test } from 'vitest';
import { highwaySurfaceHeight } from '../../../src/content/districts/highwayRamp';
import { viaductDetails } from '../../../src/levels/L3/views/viaduct';
import { loadMission } from '../../../tools/sim-runner/load';

test('the decorated rails leave both ramps and the painted lane unobstructed', async () => {
  const { world } = await loadMission('L3', 1);
  try {
    const ramps = world.systems.districts!.districts.flatMap(d => d.decay.placements.filter(p => p.assetId === 'kit.highway-onramp'));
    expect(ramps).toHaveLength(2);
    for (const low of [false, true]) {
      const geometry = viaductDetails(ramps, low).geometry();
      const vertices = geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i), z = vertices.getZ(i);
        if (x >= 167.5 && x <= 179.5) {
          // Flat litter can sit on the verge. Anything taller belongs beyond the rail.
          expect(Math.abs(z)).toBeGreaterThan(vertices.getY(i) <= 5.73 ? 2.025 : 2.31);
        } else {
          for (const ramp of ramps) expect(highwaySurfaceHeight(ramp, x, z)).toBeNull();
        }
      }
      geometry.dispose();
    }
  } finally {
    world.dispose();
  }
});
