/** g-l8-elephant (pre-deploy QA P3-7: "L8: Elephant clips its head into the parked PARCEL truck and stands across the yard
 * railing"): the drawn elephant's trunk and rump stay out of static solids, not only its 1.2 m belly circle. */
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { elephantBarrier } from '../../../src/levels/L8/arenas/moves';
import type { L8BossArenas } from '../../../src/levels/L8/L8BossArenas';
import {
  elephantFrontReach,
  elephantMaxCorrection,
  elephantProbePoints,
  elephantProbes,
  keepElephantClear,
  sweepElephant,
} from '../../../src/levels/L8/arenas/elephantBody';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
/** Horde arena with one thin wall (a railing) along x = 0. */
async function yard() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.infected!.nav.setBlocker(987654, { x: 0, z: 0, y: 0.7, halfX: 0.05, halfZ: 10, halfY: 2 }, true);
  const id = w.systems.infected!.spawn('infected.elephant', { x: -3, z: 0 }, { state: 'idle' });
  return { w, e: w.entities.get(id)! };
}
/** Runs the per-tick correction until it settles (it moves at most elephantMaxCorrection per call). */
function settle(w: SimWorld, e: Parameters<typeof keepElephantClear>[1]): number {
  let total = 0;
  for (let i = 0; i < 40; i++) {
    const step = keepElephantClear(w, e);
    expect(step).toBeLessThanOrEqual(elephantMaxCorrection + 1e-9);
    if (!step) break;
    total += step;
  }
  return total;
}
const overlaps = (w: SimWorld, e: ReturnType<SimWorld['entities']['get']> & object) =>
  elephantProbePoints(e).reduce((worst, p) => Math.max(worst, ...w.solids.staticContacts(p, p.radius, e.id).map(c => c.depth)), 0);

test('the probes span the drawn model: trunk tip 2.43 m ahead, rump 1.85 m behind', () => {
  expect(Math.max(...elephantProbes.map(p => p.along + p.radius))).toBeCloseTo(elephantFrontReach, 2);
  expect(Math.min(...elephantProbes.map(p => p.along - p.radius))).toBeLessThanOrEqual(-1.84);
});

test('a trunk through the railing is pulled back along the spine, never pushed out beyond it', async () => {
  const { w, e } = await yard();
  // Belly circle just clear of the railing (old footprint), trunk 1.2 m through it.
  Object.assign(e.transform, { x: -1.3, z: 0, yaw: 0 });
  expect(w.solids.staticContacts(e.transform, e.combat!.radius, e.id)).toEqual([]);
  expect(overlaps(w, e)).toBeGreaterThan(0.5);
  // One tick moves at most the cap (no visible pop); the rest follows over the next ticks.
  expect(keepElephantClear(w, e)).toBeCloseTo(elephantMaxCorrection, 6);
  Object.assign(e.transform, { x: -1.3, z: 0, yaw: 0 });
  const shift = settle(w, e);
  expect(shift).toBeGreaterThan(1);
  expect(e.transform.x).toBeLessThan(-1.3);
  expect(e.transform.x + elephantFrontReach).toBeLessThanOrEqual(-0.04);
  expect(overlaps(w, e)).toBeLessThanOrEqual(0.01);
  // On the far side facing away, the rump reaching back over it moves the body forward.
  Object.assign(e.transform, { x: 1.3, z: 0, yaw: 0 });
  settle(w, e);
  expect(e.transform.x - 1.85).toBeGreaterThanOrEqual(0.04);
});

test('a charge stops with the trunk at the wall, not the belly circle', async () => {
  const { w, e } = await yard();
  Object.assign(e.transform, { x: -6, z: 0, yaw: 0 });
  const free = sweepElephant(w, e, { x: 1, z: 0 }, 10);
  expect(free).toBeGreaterThan(3);
  expect(-6 + free + elephantFrontReach).toBeLessThanOrEqual(-0.04);
  expect(-6 + free + elephantFrontReach).toBeGreaterThan(-0.2);
  // The shared circle alone would have run 1.2 m further.
  expect(w.solids.sweep(e, { x: 1, z: 0 }, 10, e.combat!.radius, false, false)).toBeGreaterThan(free + 1);
});

test('wedged lengthwise between two solids, the free space is split', async () => {
  const { w, e } = await yard();
  w.systems.infected!.nav.setBlocker(987655, { x: -4.3, z: 0, y: 0.7, halfX: 0.05, halfZ: 10, halfY: 2 }, true);
  Object.assign(e.transform, { x: -1.6, z: 0, yaw: 0 });
  settle(w, e);
  // 4.2 m of room for a 4.28 m body: centred, both ends equally short.
  const front = -0.05 - (e.transform.x + elephantFrontReach),
    rear = e.transform.x - 1.85 - -4.25;
  expect(Math.abs(front - rear)).toBeLessThan(0.05);
});

test('the wall-impact tactic still counts the truck when only the trunk touches it (charge stops at the hull)', () => {
  // The yard truck as its prop body (100, 54; box-truck footprint) and a yard wall as a district collider; no other solids.
  const truck = {
    id: 'D-ZOO/l8-elephant-truck',
    assetId: 'veh.box-truck',
    half: [1.31, 1.87, 3.24],
    center: [0, 1.87, 0],
    body: { isEnabled: () => true, translation: () => ({ x: 100, y: 0, z: 54 }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) },
  };
  const wall = { id: 'D-ZOO/l8-yard-east-wall', aabb: { min: [119.75, 0, 40], max: [120.25, 3, 70] } };
  const arenas = {
    state: [],
    w: { systems: { props: { items: [truck] }, districts: { districts: [{ origin: [0, 0], decay: { colliders: [wall] } }] } } },
  } as unknown as L8BossArenas;
  const elephant = (x: number, yaw: number) =>
    ({ transform: { x, y: 0.7, z: 54, yaw }, combat: { radius: 1.2 } }) as unknown as Parameters<typeof elephantBarrier>[1];
  // Trunk tip at the hull (98.69): the belly circle is 1.2 m short of it, the trunk probe touches.
  expect(elephantBarrier(arenas, elephant(98.69 - elephantFrontReach + 0.02, 0))).toBe('D-ZOO/l8-elephant-truck');
  expect(elephantBarrier(arenas, elephant(98.69 - elephantFrontReach - 0.3, 0))).toBeUndefined();
  // Same for an authored wall reached head-first.
  expect(elephantBarrier(arenas, elephant(119.75 - elephantFrontReach + 0.02, 0))).toBe('D-ZOO/l8-yard-east-wall');
});
