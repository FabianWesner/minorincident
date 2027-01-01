import { expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { World } from '../../../tools/filmmotion/core/world';
import { Solids } from '../../../tools/filmmotion/crowd/street/solids';

test('a film fall keeps the wall just outside the root without ejecting a body already inside a prop', () => {
  const wall = { x: 0, y: 1, z: 0, halfX: 2, halfY: 1, halfZ: 0.2, yaw: Math.PI / 2 };
  const sim = {
    // No district: nothing but the two solids stands here.
    systems: {},
    solids: {
      visitSolids(_at: unknown, _radius: number, _actor: unknown, visit: (box: typeof wall, id: string) => void) {
        visit(wall, 'wall');
        visit({ ...wall, x: 0.25 }, 'prop');
      },
    },
  } as unknown as SimWorld;
  const ground = new World();
  const solids = new Solids(sim, ground);
  const fallen = { e: {} as EntitySnapshot, x: 0.25, z: 0, down: true, d: { figure: { mode: 'fall' } } };
  solids.put(fallen, true);
  expect(ground.boxes.map(box => box.x)).toEqual([0]);
  solids.put(fallen, false);
  expect(ground.boxes).toHaveLength(0);
});
