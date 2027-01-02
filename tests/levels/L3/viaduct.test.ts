import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { showTerraces } from '../../../src/levels/L3/views/commerceWalls';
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

test('distant trim returns when looking nearby or switching back overhead', () => {
  const block = new Mesh(new BoxGeometry(36, 2, 4), new MeshBasicMaterial());
  block.geometry.computeBoundingSphere();
  const district = new Group();
  district.position.x = -20;
  district.add(block);
  const road = new Vector3(198, 4, 0);
  showTerraces([block], road);
  expect(block.visible).toBe(false);
  // One end of the block is inside the range even though its centre is outside.
  showTerraces([block], new Vector3(80, 4, 0));
  expect(block.visible).toBe(true);
  showTerraces([block], road);
  showTerraces([block], undefined);
  expect(block.visible).toBe(true);
  block.geometry.dispose();
  block.material.dispose();
});
