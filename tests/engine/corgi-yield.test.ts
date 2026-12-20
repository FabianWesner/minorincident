// The standing corgi never seals the courier off (lane/corgi-yield, after the L4 seed-3 forced-nook probe where the
// dog's 0.88 m capsule plugged the 1 m corridor for 16+ s): with the courier deep in a 1 m dead-end nook and the dog
// standing in its mouth, a chaser held behind the dog makes it step aside, and reaches the courier within 4 s.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { registerScenarios } from '../../src/sim/district/loader';
import { dHypot } from '../../src/core/deterministicMath';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

// Corridor x -1..8, z -1.3..0 (open to the east); nook x 0..1.2, z 0..3.5 (dead end) off its south side. Widths fit the
// fixture's 0.5 m grid; the dog (0.88 m) and a chaser (0.7 m) still cannot pass each other in either.
const t = 0.1;
const walls = [
  { x: 3.5, z: -1.3 - t, halfX: 4.5 + 2 * t, halfZ: t },
  { x: 4.6, z: t, halfX: 3.4, halfZ: t },
  { x: -0.5, z: t, halfX: 0.5, halfZ: t },
  { x: -1 - t, z: -0.65, halfX: t, halfZ: 0.65 + 2 * t },
  { x: -t, z: 1.75, halfX: t, halfZ: 1.75 },
  { x: 1.2 + t, z: 1.75, halfX: t, halfZ: 1.75 },
  { x: 0.6, z: 3.5 + t, halfX: 0.6 + 2 * t, halfZ: t },
].map(w => ({ ...w, y: 1, halfY: 1 }));
registerScenarios({
  'corgi-nook': {
    name: 'corgi-nook',
    ground: { width: 40, depth: 40 },
    player: { x: 0.6, y: 0.705, z: 1.2 },
    navigationClearance: 0.35,
    survivor: true,
    combat: true,
    infected: true,
    walls,
  },
});

test('a corgi standing in the mouth of the courier nook steps aside; the chaser reaches her within 4 s', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('corgi-nook', 1);
  w.systems.combat!.damage.god = true;
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const courier = w.entities.get(1)!;
  const dog = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.relocate(dog, { x: 0.6, y: 0.3, z: -0.6 }, 'test.corgi-mouth', 0, false)).toBe(true);
  dog.transform.yaw = 0;
  const chaser = w.entities.get(ai.spawn('infected.runner', { x: 4, z: -0.7 }, { state: 'chase' }))!;
  let reachedAt = -1,
    stepped = false;
  for (let tick = 0; tick < 6 * 60 && reachedAt < 0; tick++) {
    w.update();
    stepped ||= !!dog.companion!.infectedYield;
    const d = dHypot(chaser.transform.x - courier.transform.x, chaser.transform.z - courier.transform.z);
    if (d < 1.25) reachedAt = tick;
  }
  expect(stepped, 'the dog stepped aside').toBe(true);
  expect(reachedAt, `chaser at ${chaser.transform.x.toFixed(2)},${chaser.transform.z.toFixed(2)} dog at ${dog.transform.x.toFixed(2)},${dog.transform.z.toFixed(2)}`).toBeGreaterThanOrEqual(0);
  expect(reachedAt / 60, 'reaches the courier within 4 s').toBeLessThan(4);
});

test('without a chaser behind it the standing corgi keeps its spot', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('corgi-nook', 1);
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const dog = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.relocate(dog, { x: 0.6, y: 0.3, z: -0.6 }, 'test.corgi-mouth', 0, false)).toBe(true);
  for (let tick = 0; tick < 3 * 60; tick++) w.update();
  expect(dog.companion!.infectedYield).toBeUndefined();
  expect(dHypot(dog.transform.x - 0.6, dog.transform.z + 0.6)).toBeLessThan(0.3);
});

test('eight closing infected can displace the corgi sideways but never lift it onto a body', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const dog = w.entities.get(w.systems.npcs!.companion.spawn())!;
  const { x, z } = w.entities.get(1)!.transform;
  expect(w.solids.relocate(dog, { x: x + 1, y: 0.3, z }, 'test.corgi-ring', 0, false)).toBe(true);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    ai.spawn('infected.runner', { x: x + 2.2 * Math.cos(angle), z: z + 2.2 * Math.sin(angle) }, { state: 'chase' });
  }
  for (let i = 0; i < 180; i++) {
    w.update();
    expect(dog.transform.y).toBeCloseTo(0.3, 6);
  }
  expect(dHypot(dog.transform.x - x - 1, dog.transform.z - z)).toBeGreaterThan(0.01);
});
