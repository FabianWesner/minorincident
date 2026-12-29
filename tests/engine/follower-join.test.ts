import { afterEach, expect, test, vi } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { updateSurvivor } from '../../src/sim/followers/survivor';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { loadLevel } from '../../tools/sim-runner/load';
import { bandCatchUpMs, escortCatchUp } from '../../src/sim/followers/pace';
import { survivorFollow } from '../../src/data/survivorRoster';
import type { EntitySnapshot } from '../../src/sim/world/types';

/**
 * PO 12-17: "When I find a survivor, they always walk extremely slow until they reach me, then they walk with my speed"
 * and "the slow walking survivors makes it very hard to protect them". A survivor of the shared band runs to the courier
 * at once and closes a lag on a moving courier faster than she walks away.
 */
const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
/** L5 (its rules and follower hooks) with the street cleared, the courier on an open 50 m lane at (-56, 56). The mission
 * is still in its cellar phase: a courier who runs past the cellar exit is teleported to the street exit (writer
 * 'l5.teleport'). At (-56, -60) that put her beyond a fence at (-41.6, -58.8) and the survivor "stalled" with no route
 * (l5-survivor-stall: a fixture artefact, not a follow bug), so every run checks the courier stayed on her lane. */
async function street() {
  const w = await loadLevel('L5', 1);
  worlds.push(w);
  w.systems.combat!.damage.god = true;
  for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
  const p = w.entities.get(1)!;
  Object.assign(p.transform, { x: -56, z: 56 });
  w.physics.playerBody!.setTranslation(p.transform, true);
  w.physics.playerBody!.setLinvel({ x: 0, y: 0, z: 0 }, true);
  w.spatial.set(1, -56, 56);
  return w;
}
function found(w: SimWorld, at: { x: number; z: number }): EntitySnapshot {
  const e = w.entities.get(w.systems.npcs!.civilians.outbreak!.spawnPedestrian(at))!;
  // Found after a long rest in its hiding place.
  e.civilian!.survivor = { key: 'join', mode: 'follow', leader: 1, slot: 0, cover: false, foundAt: w.tick, waitAt: 1e9, restAt: w.tick - 600 };
  return e;
}
const gap = (w: SimWorld, e: EntitySnapshot) => {
  const p = w.entities.get(1)!.transform;
  return Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
};
function tick(w: SimWorld, move: { x: number; z: number } | null) {
  const f = emptyInput();
  if (move) f.move = move;
  w.applyInput(f, 'keyboard');
  w.update();
}

test('catch-up pace: 1.05x in the band, 1.2x past its edge, 1.35x far behind; never below the run pace out of the band', () => {
  expect([3, 5, 7].map(escortCatchUp)).toEqual([1.05, 1.2, 1.35]);
  expect(bandCatchUpMs(4.5, 3, survivorFollow.runMs)).toBeCloseTo(4.725);
  // Behind a walking courier (2 m/s) a separated survivor still runs back at the band's 3.8 m/s.
  expect(bandCatchUpMs(2, 8, survivorFollow.runMs)).toBe(survivorFollow.runMs);
  expect(bandCatchUpMs(4.5, 8, survivorFollow.runMs)).toBeCloseTo(6.075);
});

test('a survivor found 6 m from a standing courier runs to her at once (no walk-up)', async () => {
  const w = await street(),
    p = w.entities.get(1)!.transform,
    e = found(w, { x: p.x - 6, z: p.z });
  const start = gap(w, e),
    speeds: number[] = [];
  let last = { x: e.transform.x, z: e.transform.z },
    settled = -1;
  for (let t = 0; t < 180; t++) {
    tick(w, null);
    speeds.push(Math.hypot(e.transform.x - last.x, e.transform.z - last.z) * 60);
    last = { x: e.transform.x, z: e.transform.z };
    if (settled < 0 && gap(w, e) <= 3.5) settled = t;
  }
  expect(start).toBeGreaterThan(5.5);
  // Running pace within 0.4 s of being found (it walked the whole way at 2.6 m/s before).
  expect(Math.max(...speeds.slice(0, 24))).toBeGreaterThan(survivorFollow.walkMs + 0.4);
  expect(settled).toBeGreaterThan(0);
  expect(settled / 60).toBeLessThan(1.6);
}, 60_000);

test('a survivor 9 m behind a running courier closes the gap instead of trailing at her pace', async () => {
  const w = await street(),
    p = w.entities.get(1)!.transform,
    e = found(w, { x: p.x - 9, z: p.z });
  // The courier runs on (+x) the whole time.
  for (let t = 0; t < 30; t++) tick(w, { x: 1, z: 0 });
  const behindAtStart = gap(w, e);
  let closedAt = -1;
  for (let t = 0; t < 300 && closedAt < 0; t++) {
    tick(w, { x: 1, z: 0 });
    if (gap(w, e) <= 5) closedAt = t;
  }
  expect(w.entities.get(1)!.transform.z).toBeCloseTo(56, 1);
  expect(behindAtStart).toBeGreaterThan(8);
  expect(closedAt).toBeGreaterThan(0);
  // About 9 m at +1.6 m/s, then 1.2x: well inside 5 s (the old 1.2x cap took ~6 s and longer when the courier turned).
  expect(closedAt / 60).toBeLessThan(4.5);
}, 60_000);

test('a survivor crouches from a nearby infected only while the courier holds still; when she moves on it follows', async () => {
  const w = await street(),
    p = w.entities.get(1)!,
    e = found(w, { x: p.transform.x - 3, z: p.transform.z });
  w.systems.infected!.spawn('infected.runner', { x: e.transform.x - 5, z: e.transform.z });
  const visible = vi.spyOn(w.systems.infected!.nav, 'visible').mockReturnValue(true);
  p.survivor!.velocity = { x: 0, z: 0 };
  updateSurvivor(w, e);
  expect(e.civilian!.survivor!.cover).toBe(true);
  p.survivor!.velocity = { x: 4.5, z: 0 };
  w.tick++;
  updateSurvivor(w, e);
  expect(e.civilian!.survivor!.cover).toBe(false);
  expect(e.civilian!.story?.clip).not.toBe('npc-cower');
  visible.mockRestore();
}, 60_000);

test('a survivor regroups when the close attacker is gone even while the courier is fighting', async () => {
  const w = await street(),
    p = w.entities.get(1)!.transform,
    e = found(w, { x: p.x + 2, z: p.z });
  const ai = w.requireInfected();
  ai.spawn('infected.runner', { x: p.x - 6, z: p.z });
  const close = ai.spawn('infected.runner', { x: p.x - 0.5, z: p.z });
  tick(w, null);
  expect(e.civilian!.state).toBe('flee');
  ai.release(w.entities.get(close)!);
  expect(w.followers.inCombat(e)).toBe(true);
  tick(w, null);
  expect(e.civilian!.state).toBe('calm');
  expect(e.civilian!.dangerUntil).toBe(0);
}, 60_000);
