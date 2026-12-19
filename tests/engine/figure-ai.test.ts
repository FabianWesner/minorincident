/**
 * Figure AI (lane figure-ai): pursuit lines of chasing infected, the flight watchdog and panic contagion of pedestrians.
 * The pure rules are tested on plain state; the pedestrian rules also in a loaded level through the outbreak layer.
 */
import { describe, expect, test } from 'vitest';
import { pursuit, pursuitAim, pursuitLine, type PursuitLine } from '../../src/sim/ai/infected/pursuit';
import { clearHeadingAway, flight, flightStalled } from '../../src/sim/outbreak/flight';
import { testInternals } from '../../src/sim/outbreak/Outbreak';
import { ThreatScan } from '../../src/sim/outbreak/ThreatScan';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { aheadOfSlot, columnWait } from '../../src/sim/followers/controller';
import { shovedBack } from '../../src/sim/locomotion/AgentMotion';
import { loadLevel } from '../../tools/sim-runner/load';
import type { Civilian } from '../../src/sim/npc/types';

const agent = (key: number) => ({ key, rng: 1, look: 0 });
const agents = Array.from({ length: 200 }, (_, i) => agent(i + 1));

describe('pursuit lines', () => {
  test('every infected keeps one line for life; a group holds all three', () => {
    const count: Record<PursuitLine, number> = { tail: 0, cut: 0, flank: 0 };
    for (const a of agents) {
      const line = pursuitLine(a);
      expect(pursuitLine(a)).toBe(line);
      count[line]++;
    }
    // Two in five tail, two cut, one flanks (hash spread, so within a margin).
    expect(count.tail).toBeGreaterThan(55);
    expect(count.cut).toBeGreaterThan(55);
    expect(count.flank).toBeGreaterThan(20);
    expect(new Set(agents.slice(0, 12).map(pursuitLine)).size).toBe(3);
  });

  test('the plain chase applies for a tail, a slow or riding courier, close in and far out', () => {
    const courier = { x: 0, z: 0 },
      run = { x: 4.5, z: 0 },
      cutter = agents.find(a => pursuitLine(a) === 'cut')!;
    expect(pursuitAim(agents.find(a => pursuitLine(a) === 'tail')!, 'tail', { x: -10, z: 0 }, 5, courier, run)).toBeNull();
    expect(pursuitAim(cutter, 'cut', { x: -10, z: 0 }, 5, courier, { x: 1.5, z: 0 })).toBeNull();
    expect(pursuitAim(cutter, 'cut', { x: -pursuit.nearM, z: 0 }, 5, courier, run)).toBeNull();
    expect(pursuitAim(cutter, 'cut', { x: -pursuit.farM - 1, z: 0 }, 5, courier, run)).toBeNull();
  });

  test('a cut aims ahead of her, a flank ahead and out to its own side, never farther than the caps', () => {
    const courier = { x: 0, z: 0 },
      run = { x: 0, z: 4.5 };
    for (const a of agents) {
      const line = pursuitLine(a);
      if (line === 'tail') continue;
      const aim = pursuitAim(a, line, { x: 6, z: -9 }, 5, courier, run)!;
      expect(aim.z).toBeGreaterThan(0.5);
      expect(aim.z).toBeLessThanOrEqual(pursuit.maxLeadM + 1e-9);
      if (line === 'cut') expect(aim.x).toBeCloseTo(0, 9);
      else expect(Math.abs(aim.x)).toBeCloseTo(pursuit.flankM, 9);
    }
    const flankers = agents.filter(a => pursuitLine(a) === 'flank');
    const sides = new Set(flankers.map(a => Math.sign(pursuitAim(a, 'flank', { x: 6, z: -9 }, 5, courier, run)!.x)));
    expect(sides.size).toBe(2);
  });

  test('the offset fades out towards her: no jump when a chaser closes in', () => {
    const cutter = agents.find(a => pursuitLine(a) === 'flank')!,
      courier = { x: 0, z: 0 },
      run = { x: 4.5, z: 0 };
    let last = Infinity;
    for (let d = pursuit.flankNearM + pursuit.flankFadeM; d > pursuit.flankNearM + 0.01; d -= 0.25) {
      const aim = pursuitAim(cutter, 'flank', { x: -d, z: 0 }, 5, courier, run)!,
        offset = Math.hypot(aim.x, aim.z);
      expect(offset).toBeLessThanOrEqual(last + 1e-9);
      last = offset;
    }
    expect(last).toBeLessThan(0.8);
  });

  /** Kinematic chase: twenty infected start in a clump behind a courier running a straight line; each runs at its aim. */
  const arrivals = (lineOf: (a: (typeof agents)[number]) => PursuitLine) => {
    const courier = { x: 0, z: 0 },
      v = { x: 4.5, z: 0 },
      dt = 1 / 60;
    const pack = agents.slice(0, 20).map((a, i) => ({ a, x: -12 - (i % 3), z: -1 + (i % 5) * 0.5, bearing: NaN }));
    for (let tick = 0; tick < 60 * 40 && pack.some(m => Number.isNaN(m.bearing)); tick++) {
      courier.x += v.x * dt;
      courier.z += v.z * dt;
      for (const m of pack) {
        if (!Number.isNaN(m.bearing)) continue;
        const aim = pursuitAim(m.a, lineOf(m.a), m, 5.6, courier, v) ?? courier,
          d = Math.hypot(aim.x - m.x, aim.z - m.z) || 1;
        m.x += ((aim.x - m.x) / d) * 5.6 * dt;
        m.z += ((aim.z - m.z) / d) * 5.6 * dt;
        // Bearing of the chaser as seen from her, relative to her heading, when it comes within strike approach.
        if (Math.hypot(m.x - courier.x, m.z - courier.z) <= 2.5) m.bearing = Math.atan2(m.z - courier.z, m.x - courier.x);
      }
    }
    return pack.map(m => m.bearing);
  };
  test('a group chasing a running courier closes in as a wedge on both her sides (one file behind her without the lines)', () => {
    const plain = arrivals(() => 'tail'),
      lines = arrivals(pursuitLine);
    expect(plain.every(b => !Number.isNaN(b))).toBe(true);
    expect(lines.every(b => !Number.isNaN(b))).toBe(true);
    // Behind her = bearing near +-180 degrees. "In file": within 25 degrees of straight behind.
    const inFile = (b: number) => Math.abs(Math.abs(b) - Math.PI) < (25 * Math.PI) / 180;
    expect(plain.every(inFile)).toBe(true);
    const wide = lines.filter(b => !inFile(b));
    expect(wide.length).toBeGreaterThanOrEqual(2);
    // ...and on both of her sides.
    expect(new Set(wide.map(b => Math.sign(b))).size).toBe(2);
  });
});

describe('flight watchdog', () => {
  const panic = () =>
    ({ walkSpeed: 1.3, fleeSpeed: 3.5, startleTicks: 20, refuge: null, target: null, repickAt: 0, noticed: 0 }) as NonNullable<
      Civilian['panic']
    >;

  test('fires once per window while the runner gains no ground, and never while it does', () => {
    const p = panic(),
      at = { x: 0, z: 0 };
    let fired = 0;
    for (let tick = 1; tick <= flight.stallTicks * 3 + 2; tick++) if (flightStalled(p, at, tick)) fired++;
    expect(fired).toBe(3);
    const q = panic();
    for (let tick = 1; tick <= 600; tick++) expect(flightStalled(q, { x: tick * 0.05, z: 0 }, tick)).toBe(false);
  });

  test('the run away from a threat turns to clear ground on its own side instead of pressing into a wall', () => {
    const at = { x: 0, z: 0 },
      threat = { x: -5, z: 0 };
    const open = clearHeadingAway(() => true, at, threat, 1);
    expect(open.x).toBeCloseTo(1, 9);
    expect(open.z).toBeCloseTo(0, 9);
    // A wall across x >= 1: straight away is blocked, the first clear heading is a turn to the agent's side.
    const wall = (x: number) => x < 1;
    const left = { ...clearHeadingAway(wall, at, threat, 1) },
      right = { ...clearHeadingAway(wall, at, threat, -1) };
    expect(left.x * flight.headingProbeM).toBeLessThan(1);
    expect(left.z).toBeGreaterThan(0);
    expect(right.z).toBeLessThan(0);
    expect(left.x).toBeGreaterThan(-0.4); // still away from the threat, not back towards it
    const boxed = clearHeadingAway(() => false, at, threat, 1);
    expect(boxed.x).toBeCloseTo(1, 9);
  });
});

describe('noticing', () => {
  const body = (x: number, z: number, state?: string) =>
    ({ id: 9, transform: { x, y: 0, z, yaw: 0 }, infected: state ? { state } : undefined }) as unknown as EntitySnapshot;
  const scan = () => new ThreatScan(body(0, 0), 16, Math.cos((70 * Math.PI) / 180), () => true);
  test('a person facing away hears an infected in full chase a few metres behind, not a wandering one', () => {
    // The observer faces +x (yaw 0); sources stand behind it.
    const wandering = scan();
    wandering.consider(body(-4, 0, 'wander'));
    expect(wandering.threat).toBeNull();
    const chasing = scan();
    chasing.consider(body(-4, 0, 'chase'));
    expect(chasing.threat).toEqual(expect.objectContaining({ x: -4, z: 0 }));
    const far = scan();
    far.consider(body(-(flight.chaseHeardM + 0.5), 0, 'chase'));
    expect(far.threat).toBeNull();
    // Hearing never passes a wall: the line test still decides.
    const walled = new ThreatScan(body(0, 0), 16, Math.cos((70 * Math.PI) / 180), () => false);
    walled.consider(body(-4, 0, 'chase'));
    expect(walled.threat).toBeNull();
  });
});

describe('pedestrians in a level', () => {
  test('a fleeing person who cannot move is never left running on the spot: it tries other refuges, then cowers', async () => {
    const world = await loadLevel('L4', 1);
    try {
      const outbreak = world.systems.npcs!.civilians.outbreak!,
        actor = world.entities.get(outbreak.spawnPedestrian(world.entities.get(1)!.transform))!,
        c = actor.civilian!;
      c.state = 'flee';
      c.panic!.fleeSpeed = 0; // a body that cannot gain ground, whatever the reason
      c.panic!.repickAt = world.tick;
      Object.assign(c.threat, { x: actor.transform.x + 4, z: actor.transform.z });
      const start = world.tick,
        tried = new Set<string>();
      while (c.state === 'flee' && world.tick - start < 600) {
        world.tick++;
        testInternals(outbreak).flee(actor);
        if (c.panic!.refuge) tried.add(c.panic!.refuge);
      }
      // Three refuges at 1.5 s each, then cornered.
      expect(world.tick - start).toBeLessThanOrEqual(flight.stallTicks * flight.refugeTries + 2);
      expect(tried.size).toBe(flight.refugeTries);
      expect(c.state).toBe('calm');
      expect(c.panic!.corneredUntil).toBe(world.tick + flight.corneredTicks);
      expect(c.schedule?.[0]?.anchor).toBe('refuge/shelter');
    } finally {
      world.dispose();
    }
  });

  test('panic spreads: a calm person who sees someone run in flight flees from what the runner flees from', async () => {
    const world = await loadLevel('L4', 1);
    try {
      const outbreak = world.systems.npcs!.civilians.outbreak!,
        p = world.entities.get(1)!.transform;
      const runner = world.entities.get(outbreak.spawnPedestrian({ x: p.x, z: p.z }))!,
        witness = world.entities.get(outbreak.spawnPedestrian({ x: p.x + 3, z: p.z }))!,
        danger = { x: p.x - 6, z: p.z };
      runner.civilian!.state = 'flee';
      Object.assign(runner.civilian!.threat, danger);
      runner.motion = { velocity: { x: 3.4, z: 0 }, speed: 3.4, moving: true, distance: 0 };
      witness.transform.yaw = Math.PI; // facing -x, towards the runner
      const internals = testInternals(outbreak);
      internals.runners.length = 0;
      internals.runners.push(runner);
      expect(witness.civilian!.state).toBe('calm');
      internals.perceive(witness);
      expect(witness.civilian!.state).toBe('alarmed');
      expect(witness.civilian!.threat.x).toBeCloseTo(danger.x, 6);
      expect(witness.civilian!.threat.z).toBeCloseTo(danger.z, 6);
      // A slow walker in the flee state is no sign of danger.
      const other = world.entities.get(outbreak.spawnPedestrian({ x: p.x + 3, z: p.z + 2 }))!;
      other.transform.yaw = Math.PI;
      runner.motion.speed = 0.5;
      internals.runners.length = 0;
      world.tick += 2;
      // (runners are collected by the outbreak update from `runsInPanic`; a slow one is not collected)
      internals.perceive(other);
      expect(other.civilian!.state).toBe('calm');
    } finally {
      world.dispose();
    }
  });
});

describe('column wait', () => {
  test('a follower between a moving courier and its slot waits; behind its slot, beside her or with her standing it walks', () => {
    const courier = { x: 0, z: 0 },
      slot = { x: -6, z: 0 };
    expect(aheadOfSlot({ x: -3, z: 1 }, slot, courier, 4.5)).toBe(true);
    // Behind its slot: catch up.
    expect(aheadOfSlot({ x: -8, z: 0 }, slot, courier, 4.5)).toBe(false);
    // Inside her personal space: the slot (and the yield rule) move it out.
    expect(aheadOfSlot({ x: -columnWait.clearM + 0.1, z: 0 }, slot, courier, 4.5)).toBe(false);
    // A standing courier: the formation settles on her as before.
    expect(aheadOfSlot({ x: -3, z: 1 }, slot, courier, 0.5)).toBe(false);
    // The wait ends as the slot passes: over a walk-away the answer flips exactly once (no flicker).
    let flips = 0,
      last = true;
    for (let t = 0; t < 240; t++) {
      const c = { x: (t / 60) * 4.5, z: 0 },
        s = { x: c.x - 6, z: 0 },
        now = aheadOfSlot({ x: -3, z: 1 }, s, c, 4.5);
      if (now !== last) flips++;
      last = now;
    }
    expect(flips).toBe(1);
    expect(last).toBe(false);
  });
});

describe('facing in a jam', () => {
  test('a body pushed back against its own way does not turn to the push; ordinary travel and sideways steps still turn it', () => {
    const own = { vx: 0, vz: 3 };
    expect(shovedBack(own, 0, -0.02)).toBe(true);
    expect(shovedBack(own, 0.01, 0.04)).toBe(false);
    expect(shovedBack(own, 0.03, 0)).toBe(false);
    expect(shovedBack(undefined, 0, -0.02)).toBe(false);
  });
});
