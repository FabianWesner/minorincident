/** A rocket flings a parked car half a metre into the people beside it: they stood inside it for up to 48 ticks and then leapt out by a metre. */
import { expect, test } from 'vitest';
import { propFootprint } from '../../../src/sim/interact/PropSystem';
import { actorRadius } from '../../../src/sim/world/SolidRegistry';
import { boxContact } from '../../../src/sim/world/SolidGeometry';
import { loadMission } from '../../../tools/sim-runner/load';

test('a car flung by a rocket shoves people out of its way', async () => {
  const { world: w } = await loadMission('L7', 1);
  try {
    for (let i = 0; i < 5; i++) w.update();
    w.systems.combat!.damage.god = true;
    const contact = { depth: 0, nx: 0, nz: 0, inside: false };
    let people = 0,
      moved = 0;
    for (const car of w.systems.props!.items.filter(p => p.assetId === 'veh.pickup-red')) {
      const [x0, , z0] = car.pose.p,
        near: number[] = [];
      for (const r of [2.2, 3, 3.8, 4.6])
        for (const a of [-0.5, 0, 0.5]) {
          const at = { x: x0 + 1.2 + Math.cos(a) * r, z: z0 + Math.sin(a) * r };
          if (w.systems.infected!.nav.clear(at.x, at.z, 0.4)) near.push(w.systems.npcs!.civilians.spawn('cashier', at));
        }
      people += near.length;
      w.systems.explosions!.blast('explosion.rocket', { x: x0 - 1.6, z: z0 }, { sourceId: 1, actionId: 'weapon.rocket-launcher' });
      const was = new Map<number, { x: number; z: number }>();
      for (let t = 0; t < 90; t++) {
        w.update();
        const box = propFootprint(car);
        for (const id of near) {
          const e = w.entities.get(id)!,
            at = e.transform,
            before = was.get(id) ?? at;
          expect(boxContact({ ...box, ...box.navFootprint }, at.x, at.z, actorRadius(e), contact).depth).toBeLessThan(0.15);
          expect(Math.hypot(at.x - before.x, at.z - before.z)).toBeLessThan(0.2);
          was.set(id, { x: at.x, z: at.z });
        }
      }
      moved = Math.max(moved, Math.hypot(car.pose.p[0] - x0, car.pose.p[2] - z0));
    }
    expect(people).toBeGreaterThan(8);
    expect(moved).toBeGreaterThan(0.3);
  } finally {
    w.dispose();
  }
}, 120_000);
