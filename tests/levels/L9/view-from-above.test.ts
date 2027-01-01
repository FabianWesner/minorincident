import { expect, test } from 'vitest';
import { crossing } from '../../../src/content/districts/crossing';
import { dHypot } from '../../../src/core/deterministicMath';
import { RoadLens } from '../../../src/levels/L9/views/driver';
import type { LevelViewHost } from '../../../src/render/levelView';
import { View } from '../../../src/render/View';
import { preset } from '../../../src/sim/progression/Campaign';
import { loadLevel } from '../../../tools/sim-runner/load';

// PO 2027-01-01: L9 is played from above like every level. The lens leads the vehicle and stands farther away than on foot.
test('on every route nothing stands between the lens above and the vehicle for longer than a glance', async () => {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'high' });
  try {
    for (const route of crossing.routes) {
      const view = new View(),
        lens = new RoadLens(),
        transform = { x: route.points[0][0], y: 0.7, z: route.points[0][1], yaw: 0 };
      view.reset(transform);
      view.driving = view.driverWide = true;
      const car = { entity: { transform, vehicle: { forwardSpeed: 12 } } };
      const level = { state: { phase: 'driving', carId: 17 }, driving: { holding: () => false } };
      const host = {
        view,
        camera: view.camera,
        vehicles: () => null,
        world: { scenario: 'L9', systems: { missions: { controller: { id: 'L9', level } }, vehicles: { active: 17, cars: new Map([[17, car]]) } } },
      } as unknown as LevelViewHost;
      let hidden = 0,
        longest = 0,
        where = '';
      for (const [i, to] of route.points.slice(1).entries()) {
        const from = route.points[i],
          far = dHypot(to[0] - from[0], to[1] - from[1]);
        transform.yaw = -Math.atan2(to[1] - from[1], to[0] - from[0]);
        for (let m = 0; m < far; m += 0.6) {
          transform.x = from[0] + ((to[0] - from[0]) * m) / far;
          transform.z = from[1] + ((to[1] - from[1]) * m) / far;
          lens.update(host, 1 / 20);
          view.update(transform, 1 / 20);
          const { position: p } = view.camera;
          // From half a metre over the roof up to the lens.
          const roof = 3.2;
          let free = true;
          for (let k = 0.02; free && k < 1; k += 0.02)
            free = world.solids.clear(
              { x: transform.x + (p.x - transform.x) * k, y: roof + (p.y - roof) * k, z: transform.z + (p.z - transform.z) * k },
              0.1,
              undefined,
              false,
            );
          hidden = free ? 0 : hidden + 1;
          if (hidden > longest) {
            longest = hidden;
            where = `${route.id} ${transform.x.toFixed(0)},${transform.z.toFixed(0)}`;
          }
        }
      }
      // Twenty pictures a second: the sign gantries cross the line of sight for a moment.
      expect(longest / 20, where).toBeLessThan(0.5);
    }
  } finally {
    world.dispose();
  }
});
