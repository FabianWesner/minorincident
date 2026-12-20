/**
 * Surround ring around a slow courier (src/sim/ai/infected/pursuit.ts `ring`): every chaser closes on its own bearing
 * around her, still decreases its distance every step, and commits straight in inside the commit distance.
 */
import { describe, expect, test } from 'vitest';
import { ring, ringAim, ringMaxTan, ringSlot } from '../../src/sim/ai/infected/pursuit';
import { SimWorld } from '../../src/sim/root/SimWorld';

const agent = (key: number) => ({ key, rng: 1, look: 0 });
const dt = 1 / 60;
const DEG = 180 / Math.PI;

/** Circular coverage of a set of bearings (degrees): 360 minus the widest empty arc between neighbours. */
function coverage(angles: number[]): number {
  const sorted = angles.map(a => ((a % 360) + 360) % 360).sort((a, b) => a - b);
  let gap = sorted[0] + 360 - sorted[sorted.length - 1];
  for (let i = 1; i < sorted.length; i++) gap = Math.max(gap, sorted[i] - sorted[i - 1]);
  return 360 - gap;
}

interface Kinematics {
  key: number;
  x: number;
  z: number;
  started: number;
  approachedAt?: number;
  approachDeg?: number;
  arrivedAt?: number;
  maxIncrease: number;
  distance: number;
}
/** Kinematic chase of a standing courier at the origin by `count` bodies of `runMs` starting together 16 m west, using
 * the same ringAim direction as the human brain; a straight chase uses the courier point directly. Contact is 1.3 m. */
function chase(count: number, useRing: boolean, runMs = 5): Kinematics[] {
  const bodies: Kinematics[] = Array.from({ length: count }, (_, i) => ({
    key: i + 1,
    x: -16,
    z: 0,
    started: 0,
    maxIncrease: 0,
    distance: 16,
  }));
  const courier = { x: 0, z: 0 };
  for (let tick = 1; tick <= 60 * 30; tick++) {
    for (const b of bodies) {
      if (b.arrivedAt !== undefined) continue;
      const prev = b.distance,
        d = Math.hypot(b.x - courier.x, b.z - courier.z);
      if (b.approachedAt === undefined && d <= 2) {
        b.approachedAt = tick;
        b.approachDeg = Math.atan2(b.z - courier.z, b.x - courier.x) * DEG;
      }
      if (d <= 1.3) {
        b.arrivedAt = tick;
        b.distance = d;
        continue;
      }
      const aim = useRing && d <= ring.farM ? ringAim(agent(b.key), b, courier) : courier,
        dx = aim.x - b.x,
        dz = aim.z - b.z,
        length = Math.hypot(dx, dz) || 1,
        step = Math.min(runMs * dt, d);
      b.x += (dx / length) * step;
      b.z += (dz / length) * step;
      const next = Math.hypot(b.x - courier.x, b.z - courier.z);
      b.maxIncrease = Math.max(b.maxIncrease, next - prev);
      b.distance = next;
    }
  }
  return bodies;
}

describe('slow-courier surround ring', () => {
  test('8 chasers from one side cover at least 270 degrees at 2 m (4 at least 180), all closing monotonically', () => {
    for (const [count, minimum] of [
      [8, 270],
      [4, 180],
    ] as const) {
      const ringed = chase(count, true);
      const straight = chase(count, false);
      expect(ringed.every(b => b.arrivedAt !== undefined)).toBe(true);
      expect(straight.every(b => b.arrivedAt !== undefined)).toBe(true);
      const covered = coverage(ringed.map(b => b.approachDeg!)),
        straightCovered = coverage(straight.map(b => b.approachDeg!));
      expect(covered, `${count} ring coverage`).toBeGreaterThanOrEqual(minimum);
      // Before the ring, a pack from one side covers only its own narrow fan.
      expect(straightCovered).toBeLessThan(45);
      for (const b of ringed) {
        expect(b.maxIncrease, `body ${b.key} never recedes`).toBeLessThanOrEqual(0.0001);
        expect(b.approachedAt).toBeLessThan(b.arrivedAt! + 1);
      }
      const firstRing = Math.min(...ringed.map(b => b.arrivedAt!)),
        firstStraight = Math.min(...straight.map(b => b.arrivedAt!));
      expect(firstRing, 'first contact not more than 10 % slower').toBeLessThanOrEqual(firstStraight * 1.1);
    }
  });

  test('every body commits straight at its slot inside the last 4 m', () => {
    for (let key = 1; key <= 12; key++) {
      const a = agent(key),
        to = { x: 0, z: 0 };
      // Outside the commit distance the aim leads around the ring (not at her, unless the slot is already aligned).
      expect(ringAim(a, { x: -ring.commitM - 0.5, z: 0.2 }, to).x).not.toBeCloseTo(to.x, 3);
      // Inside it (and at the boundary) every chaser runs straight at her.
      for (const d of [ring.commitM, ring.commitM - 0.1, 2, 1.2]) {
        const aim = ringAim(a, { x: -d * 0.99, z: d * 0.1 }, to);
        expect({ ...aim }).toEqual(to);
      }
    }
    expect(ring.commitM).toBeGreaterThanOrEqual(3);
    expect(ring.commitM).toBeLessThanOrEqual(4);
  });

  test('a chaser keeps closing on its slot from 16 m even opposite its starting bearing', () => {
    const a = agent(1),
      from = { x: -16, z: 0 },
      aim = ringAim(a, from, { x: 0, z: 0 }),
      before = Math.hypot(from.x, from.z),
      next = { x: from.x + (aim.x - from.x) * 0.075, z: from.z + (aim.z - from.z) * 0.075 },
      after = Math.hypot(next.x, next.z),
      toSlot = ringSlot(a) - Math.atan2(from.z, from.x);
    expect(after).toBeLessThan(before);
    // The radial component never turns tangent: the step closes distance by at least 1/sqrt(1 + maxTan^2).
    expect((before - after) / 0.075).toBeGreaterThanOrEqual(1 / Math.sqrt(1 + ring.maxTan ** 2) - 1e-9);
    expect(Math.abs(toSlot)).toBeGreaterThan(0);
  });
});


test('native arena: 8 runners from one side take 270+ degrees around a standing courier and close monotonically', async () => {
  const world = new SimWorld();
  await world.init();
  try {
    world.loadScenario('horde-arena', 1);
    world.systems.combat!.damage.god = true;
    const ai = world.systems.infected!,
      player = world.entities.get(1)!;
    ai.configureHumanBrain();
    const bodies = Array.from({ length: 8 }, (_, i) => {
      const bearing = Math.PI + ((i - 3.5) / 7) * (30 / DEG),
        id = ai.spawn('infected.runner', { x: Math.cos(bearing) * 16, z: Math.sin(bearing) * 16 }, { state: 'chase' }),
        e = world.entities.get(id)!,
        brain = e.infected!.human!;
      brain.mode = 'chase';
      brain.targetId = 1;
      brain.pauseUntil = 0;
      brain.looking = false;
      brain.seenX = 0;
      brain.seenZ = 0;
      e.infected!.state = 'chase';
      return { id, distance: 16, maxIncrease: 0, approachDeg: undefined as number | undefined };
    });
    for (let tick = 0; tick < 60 * 15 && bodies.some(b => b.approachDeg === undefined); tick++) {
      world.update();
      const p = player.transform;
      for (const b of bodies) {
        const e = world.entities.get(b.id)!,
          dx = e.transform.x - p.x,
          dz = e.transform.z - p.z,
          d = Math.hypot(dx, dz);
        if (b.approachDeg === undefined) {
          b.maxIncrease = Math.max(b.maxIncrease, d - b.distance);
          b.distance = d;
          if (d <= 2) b.approachDeg = Math.atan2(dz, dx) * DEG;
        }
      }
    }
    expect(bodies.every(b => b.approachDeg !== undefined)).toBe(true);
    expect(coverage(bodies.map(b => b.approachDeg!))).toBeGreaterThanOrEqual(270);
    expect(Math.max(...bodies.map(b => b.maxIncrease))).toBeLessThanOrEqual(0.05);
  } finally {
    world.dispose();
  }
});


test('a slow moving courier is still closed on: the inward component beats her pace by the closing floor', () => {
  for (const runMs of [4.4, 4.9, 5.4]) {
    const standing = ringMaxTan(runMs, 0);
    expect(standing).toBe(ring.maxTan);
    for (const targetMs of [0.5, 1, 1.4]) {
      const tan = ringMaxTan(runMs, targetMs),
        closing = (runMs / Math.sqrt(1 + tan * tan)) - targetMs;
      expect(closing).toBeGreaterThanOrEqual(ring.closeMs - 1e-9);
      expect(tan).toBeLessThanOrEqual(standing);
    }
  }
});
