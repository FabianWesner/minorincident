/**
 * Native sim probe for the slow-courier surround ring (docs/reports/ds-infected-ring/README.md). Loads the open
 * horde-arena, puts `count` human runners on one side at 16 m from the standing courier, drives the sim tick by tick and
 * reports: angular coverage of their approach bearings when each first reaches 2 m, whether every distance to the
 * courier falls monotonically (max increase, violations over 0.05 m), the tick of first attack / first 2 m, and the
 * bearing at which each body commits (inside 3.5 m, straight in).
 *
 * Usage: node --import tsx/esm tools/qa/infected-ring/probe.ts [--count 8] [--seed 1] [--out test-results/infected-ring]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import '../../../src/debug/scenarios';

const DEG = 180 / Math.PI;
const startRadiusM = 16;
const contactM = 1.5;
const angleAtM = 2;

interface Body {
  id: number;
  key: number;
  startDeg: number;
  distance: number;
  maxIncrease: number;
  violations: number;
  approachedAt?: number;
  approachDeg?: number;
  within15At?: number;
  attackAt?: number;
  commitBearingDeg?: number;
  commitBearingSpreadDeg?: number;
  firstState?: string;
}

function coverage(degrees: number[]): number {
  if (degrees.length < 2) return 0;
  const sorted = degrees.map(a => ((a % 360) + 360) % 360).sort((a, b) => a - b);
  let gap = sorted[0] + 360 - sorted[sorted.length - 1];
  for (let i = 1; i < sorted.length; i++) gap = Math.max(gap, sorted[i] - sorted[i - 1]);
  return 360 - gap;
}

/** Spawn `count` runners on the west side at 16 m, already chasing the courier (the native chase path, no notice beat). */
function spawnOnOneSide(world: SimWorld, count: number): Body[] {
  const player = world.entities.get(1)!,
    ai = world.systems.infected!,
    bodies: Body[] = [];
  ai.configureHumanBrain();
  for (let i = 0; i < count; i++) {
    // All on the west side at the same 16 m radius, spread over the narrow fan a pack arrives in.
    const bearing = Math.PI + ((i - (count - 1) / 2) / Math.max(1, count - 1)) * (30 / DEG),
      x = Math.cos(bearing) * startRadiusM,
      z = Math.sin(bearing) * startRadiusM;
    const id = ai.spawn('infected.runner', { x, z }, { state: 'chase' }),
      e = world.entities.get(id)!,
      brain = e.infected!.human!;
    brain.mode = 'chase';
    brain.targetId = 1;
    brain.pauseUntil = 0;
    brain.looking = false;
    brain.seenX = player.transform.x;
    brain.seenZ = player.transform.z;
    e.infected!.state = 'chase';
    const startDeg = Math.atan2(e.transform.z - player.transform.z, e.transform.x - player.transform.x) * DEG;
    bodies.push({ id, key: e.agent!.key, startDeg, distance: startRadiusM, maxIncrease: 0, violations: 0 });
  }
  return bodies;
}

async function probe(count: number, seed: number) {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('horde-arena', seed);
  world.systems.combat!.damage.god = true;
  const player = world.entities.get(1)!;
  const bodies = spawnOnOneSide(world, count);
  const byId = new Map(bodies.map(b => [b.id, b]));
  const maxTicks = 60 * 20;
  let firstAttackTick: number | null = null;
  let firstWithin2Tick: number | null = null;
  let firstWithin15Tick: number | null = null;
  let ticks = 0;
  for (let tick = 1; tick <= maxTicks; tick++) {
    world.update();
    ticks = tick;
    const p = player.transform;
    let allDone = true;
    for (const b of byId.values()) {
      const e = world.entities.get(b.id)!,
        dx = e.transform.x - p.x,
        dz = e.transform.z - p.z,
        d = Math.hypot(dx, dz);
      // Monotonic closure up to contact: once inside contact the body holds/strikes at arm's reach.
      if (b.within15At === undefined) {
        const increase = d - b.distance;
        if (increase > b.maxIncrease) b.maxIncrease = increase;
        if (increase > 0.05) b.violations++;
        if (d <= contactM) b.within15At = tick;
      }
      if (b.approachedAt === undefined && d <= angleAtM) {
        b.approachedAt = tick;
        b.approachDeg = Math.atan2(dz, dx) * DEG;
      }
      if (b.attackAt === undefined && e.infected!.state === 'attack') {
        b.attackAt = tick;
        b.firstState = e.infected!.state;
        if (firstAttackTick === null) firstAttackTick = tick;
      }
      // Bearing while inside the commit distance (3.5 m), before it stops to strike.
      if (b.distance <= 3.5 && b.within15At === undefined && b.attackAt === undefined) {
        const bearing = Math.atan2(dz, dx) * DEG;
        if (b.commitBearingDeg === undefined) b.commitBearingDeg = bearing;
      }
      b.distance = d;
      if (b.approachedAt === undefined || b.within15At === undefined || b.attackAt === undefined) allDone = false;
    }
    const minD = Math.min(...[...byId.values()].map(b => b.distance));
    if (firstWithin2Tick === null && minD <= angleAtM) firstWithin2Tick = tick;
    if (firstWithin15Tick === null && minD <= contactM) firstWithin15Tick = tick;
    if (allDone) break;
  }
  // How much the bearing moved between entering the commit distance (3.5 m) and reaching 2 m: zero is straight in.
  for (const b of byId.values()) {
    if (b.commitBearingDeg !== undefined && b.approachDeg !== undefined) {
      let delta = Math.abs(b.approachDeg - b.commitBearingDeg) % 360;
      if (delta > 180) delta = 360 - delta;
      b.commitBearingSpreadDeg = delta;
    }
  }
  const approached = bodies.filter(b => b.approachDeg !== undefined);
  const result = {
    count,
    seed,
    ticks,
    completedAt2m: approached.length,
    approachCoverageDeg: +coverage(approached.map(b => b.approachDeg!)).toFixed(1),
    approachSpanDeg: +(
      Math.max(...approached.map(b => b.approachDeg!)) - Math.min(...approached.map(b => b.approachDeg!))
    ).toFixed(1),
    maxDistanceIncreaseM: +Math.max(0, ...bodies.map(b => b.maxIncrease)).toFixed(4),
    monotonicViolationsOver5cm: bodies.reduce((n, b) => n + b.violations, 0),
    firstWithin2Tick: firstWithin2Tick,
    firstWithin15Tick: firstWithin15Tick,
    firstAttackTick,
    commitToApproachMaxDeg: +(Math.max(0, ...bodies.map(b => b.commitBearingSpreadDeg ?? 0))).toFixed(1),
    bodies: bodies.map(b => ({
      id: b.id,
      key: b.key,
      approachDeg: b.approachDeg === undefined ? null : +b.approachDeg.toFixed(1),
      approachedAt: b.approachedAt ?? null,
      within15At: b.within15At ?? null,
      attackAt: b.attackAt ?? null,
      maxIncreaseM: +b.maxIncrease.toFixed(4),
      violations: b.violations,
    })),
  };
  world.dispose();
  return result;
}

if (process.argv[1]?.endsWith('probe.ts')) {
  const { values } = parseArgs({
    options: {
      count: { type: 'string', default: '8' },
      seed: { type: 'string', default: '1' },
      out: { type: 'string', default: 'test-results/infected-ring' },
    },
  });
  const count = Number(values.count),
    seed = Number(values.seed);
  const result = await probe(count, seed);
  await mkdir(values.out!, { recursive: true });
  await writeFile(`${values.out!}/probe-${count}.json`, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ ...result, bodies: undefined, bodyCount: result.bodies.length }));
  process.exit(0);
}
