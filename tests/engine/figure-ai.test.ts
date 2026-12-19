/**
 * Figure AI (lane figure-ai): the flight watchdog, panic contagion and chase hearing of pedestrians, and facing in a
 * group. The pure rules are tested on plain state; the pedestrian rules also in a loaded level through the outbreak layer.
 */
import { describe, expect, test } from 'vitest';
import { clearHeadingAway, flight, flightStalled } from '../../src/sim/outbreak/flight';
import { testInternals } from '../../src/sim/outbreak/Outbreak';
import { ThreatScan } from '../../src/sim/outbreak/ThreatScan';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { shovedBack } from '../../src/sim/locomotion/AgentMotion';
import { loadLevel } from '../../tools/sim-runner/load';
import type { Civilian } from '../../src/sim/npc/types';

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

describe('facing in a jam', () => {
  test('a body pushed back against its own way does not turn to the push; ordinary travel and sideways steps still turn it', () => {
    const own = { vx: 0, vz: 3 };
    expect(shovedBack(own, 0, -0.02)).toBe(true);
    expect(shovedBack(own, 0.01, 0.04)).toBe(false);
    expect(shovedBack(own, 0.03, 0)).toBe(false);
    expect(shovedBack(undefined, 0, -0.02)).toBe(false);
  });
});
