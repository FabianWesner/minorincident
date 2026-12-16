// A solid that settles over a body (L4 seed 1, t9810: a thrown prop landed on a dead Alpha) pushes it out of the box.
// The static push-out ignores bodies and the 4 m repair found no clear spot, so the commit published the corpse 3 m away
// on top of a live brute (three collision-invariant failures). A large corpse now stays where it lies and stops being a
// body (the solid is the obstacle); any other body keeps its committed pose rather than end inside a neighbour.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { actorRadius } from '../../src/sim/world/SolidRegistry';
import { actor } from '../../src/sim/world/actorContact';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
const commit = (w: SimWorld) => {
  w.tick++;
  w.solids.commit();
};

test.each([
  ['a large corpse stays where it lies and stops being a body', true],
  ['a living body keeps its committed pose', false],
] as const)('a body displaced by a new solid never lands on a live body: %s', async (_name, dead) => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  const infected = w.systems.infected!;
  const bodyId = infected.spawn('infected.alpha', { x: 20, z: 0 }, { state: 'idle' });
  // Entity reads are views: fetch each body again after another spawn.
  let body = w.entities.get(bodyId)!;
  if (dead) {
    body.health.current = 0;
    Object.assign(body.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
    infected.settle(body);
  }
  commit(w);
  commit(w);
  const r = actorRadius(w.entities.get(bodyId)!);
  // A pocket west of the body (x 16.5..19.5, z -1.3..1.3), walled on every other side out to ~6 m.
  const walls = [
    { x: 19, z: 4.3, halfX: 6, halfZ: 3 },
    { x: 19, z: -4.3, halfX: 6, halfZ: 3 },
    { x: 13.5, z: 0, halfX: 3, halfZ: 1.3 },
    { x: 25.5, z: 0, halfX: 3, halfZ: 1.3 },
  ];
  walls.forEach((wall, i) => infected.nav.setBlocker(987700 + i, { ...wall, y: 0.7, halfY: 1 }, true));
  commit(w);
  // A live body stands where the push-out lands the displaced one.
  const at = dead ? 17.6 : 18.2;
  const liveId = infected.spawn('infected.alpha', { x: at, z: 0 }, { state: 'idle' });
  commit(w);
  let live = w.entities.get(liveId)!;
  expect(live.pendingAdmission).toBeUndefined();
  expect(Math.hypot(live.transform.x - at, live.transform.z)).toBeLessThan(0.05);
  // The new solid settles over the body (x 19.5..22.5).
  infected.nav.setBlocker(987710, { x: 21, z: 0, y: 0.7, halfX: 1.5, halfZ: 1.5, halfY: 1 }, true);
  commit(w);
  commit(w);
  body = w.entities.get(bodyId)!;
  live = w.entities.get(liveId)!;
  expect(body.transform).toMatchObject({ x: 20, z: 0 });
  expect(body.hidden).not.toBe(true);
  expect(Math.hypot(body.transform.x - live.transform.x, body.transform.z - live.transform.z)).toBeGreaterThanOrEqual(
    r + actorRadius(live) - 0.021,
  );
  if (dead) {
    expect(body.underSolid).toBe(true);
    expect(actor(body, w)).toBe(false);
    expect(w.solids.snapshot().failures).toBe(0);
    // The solid leaves: the corpse is a body again (re-checked on its beat), where it lies.
    infected.nav.setBlocker(987710, { x: 21, z: 0, y: 0.7, halfX: 1.5, halfZ: 1.5, halfY: 1 }, false);
    for (let i = 0; i < 31; i++) commit(w);
    body = w.entities.get(bodyId)!;
    expect(body.underSolid).toBeUndefined();
    expect(actor(body, w)).toBe(true);
    expect(body.transform).toMatchObject({ x: 20, z: 0 });
    expect(w.solids.snapshot().failures).toBe(0);
  }
});
