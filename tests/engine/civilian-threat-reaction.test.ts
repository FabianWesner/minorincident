/** The shared threat reaction (PO 12-16 L6 shelter) and the infected's fair, committed target choice. */
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { perceivedThreat, reactHeld, threatReaction } from '../../src/sim/npc/threatReaction';
import { archetypeRetarget } from '../../src/sim/ai/infected/targetChoice';
import { lockHeld, targetChoice } from '../../src/sim/ai/infected/targetLock';
import { ticks } from '../../src/core/maths';
import type { EntitySnapshot } from '../../src/sim/world/types';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
async function arena() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  return w;
}
function place(w: SimWorld, e: EntitySnapshot, x: number, z: number) {
  e.transform.x = x;
  e.transform.z = z;
  w.spatial.set(e.id, x, z);
  if (e.id === 1) w.physics.playerBody!.setTranslation(e.transform, true);
}
function seated(w: SimWorld, x: number, z: number): EntitySnapshot {
  const e = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x, z }))!;
  const c = e.civilian!;
  c.story = { clip: 'npc-sit', start: 0 };
  c.schedule = [{ activity: 'sit', anchor: 'test/sit', target: { x, z }, facing: { x: x + 3, z }, ticks: 36000 }];
  c.scheduleStep = 0;
  return e;
}
const run = (w: SimWorld, e: EntitySnapshot, n: number) => {
  for (let i = 0; i < n; i++) {
    reactHeld(w, e);
    w.tick++;
  }
};

test('a held sitter perceives an infected in any facing, stands, flees from it, then returns and sits again', async () => {
  const w = await arena();
  place(w, w.entities.get(1)!, -60, 0);
  const sitter = seated(w, 5, 0);
  sitter.transform.yaw = Math.PI; // back to the infected
  const infected = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: 9, z: 0 }))!;
  expect(perceivedThreat(w, sitter)?.id).toBe(infected.id);
  run(w, sitter, 90);
  const c = sitter.civilian!;
  expect(c.story).toBeNull();
  expect(c.state).toBe('flee');
  expect(c.dangerUntil!).toBeGreaterThan(w.tick);
  expect(sitter.transform.x).toBeLessThan(3.5);
  // A chaser that keeps on its heels does not lead it away from its held spot: past the leash it runs across instead.
  let farthest = 0;
  for (let i = 0; i < 900; i++) {
    infected.transform.x = sitter.transform.x + 2;
    infected.transform.z = sitter.transform.z;
    run(w, sitter, 1);
    farthest = Math.max(farthest, Math.hypot(sitter.transform.x - 5, sitter.transform.z));
  }
  expect(farthest).toBeGreaterThan(threatReaction.legM);
  expect(farthest).toBeLessThan(threatReaction.leashM + 0.5);
  // Threat gone: calm after calmS, walk back, sit again with the saved pose and seat activity.
  infected.health.current = 0;
  let longest = 0;
  for (let i = 0; i < ticks(threatReaction.calmS) + 600; i++) {
    const { x, z } = sitter.transform;
    run(w, sitter, 1);
    longest = Math.max(longest, Math.hypot(sitter.transform.x - x, sitter.transform.z - z));
  }
  // He walks all the way to his spot: the last of it is no jump.
  expect(longest * 60).toBeLessThan(threatReaction.runMs + 0.1);
  expect(c.startled).toBeUndefined();
  expect(c.state).toBe('calm');
  expect(c.story?.clip).toBe('npc-sit');
  expect(c.schedule![0].activity).toBe('sit');
  expect(Math.hypot(sitter.transform.x - 5, sitter.transform.z)).toBeLessThan(0.05);
});

test('a held survivor runs toward the courier when she is the safe side, and stops beside her', async () => {
  const w = await arena();
  const courier = w.entities.get(1)!;
  place(w, courier, -2, 0);
  const survivor = seated(w, 5, 0);
  w.systems.infected!.spawn('infected.runner', { x: 9, z: 0.5 });
  run(w, survivor, 180);
  const d = Math.hypot(survivor.transform.x - courier.transform.x, survivor.transform.z - courier.transform.z);
  expect(d).toBeLessThan(threatReaction.courierStopM + 0.6);
  expect(survivor.civilian!.state).toBe('flee');
});

test('no reaction without a perceived infected, and an infected beyond sight range is ignored', async () => {
  const w = await arena();
  place(w, w.entities.get(1)!, -60, 0);
  const sitter = seated(w, 5, 0);
  expect(reactHeld(w, sitter)).toBe(false);
  w.systems.infected!.spawn('infected.runner', { x: 5 + threatReaction.seeM + 1, z: 0 });
  expect(reactHeld(w, sitter)).toBe(false);
  expect(sitter.civilian!.story?.clip).toBe('npc-sit');
});

test('archetype bodies pick the nearer noticed human over the courier and keep a fresh lock', async () => {
  const w = await arena();
  const ai = w.systems.infected!;
  ai.configureHumanBrain();
  const courier = w.entities.get(1)!;
  put(courier, 9, 0);
  const brute = w.entities.get(ai.spawn('infected.brute', { x: 0, z: 0 }))!;
  brute.transform.yaw = 0; // facing +x
  const b = brute.infected!;
  b.state = 'chase';
  b.heardTargetId = 0;
  const civ = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x: 3, z: 0.4 }))!;
  // A lock on the courier older than the minimum: the nearer civilian takes over on the next beat.
  b.lockedTargetId = 1;
  b.targetLockedAt = w.tick - ticks(targetChoice.minLockS) - 1;
  for (let i = 0; i < targetChoice.cadenceTicks; i++, w.tick++) archetypeRetarget(ai, brute, b);
  expect(b.heardTargetId).toBe(civ.id);
  expect(lockHeld(w.tick, b.targetLockedAt)).toBe(true);
  // The courier steps closer than the civilian at once: the fresh lock holds it on the civilian.
  put(courier, 1, 0);
  for (let i = 0; i < targetChoice.cadenceTicks; i++, w.tick++) archetypeRetarget(ai, brute, b);
  expect(b.heardTargetId).toBe(civ.id);
  function put(e: EntitySnapshot, x: number, z: number) {
    e.transform.x = x;
    e.transform.z = z;
    w.spatial.set(e.id, x, z);
  }
});
