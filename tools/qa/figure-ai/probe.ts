/**
 * Figure behaviour probe (lane figure-ai): plays a level with the native complete bot and measures how its figures
 * move, per class (infected, civilians, allies, survivors, animals, companion). Read-only over the sim: positions and
 * AI states are sampled after each tick; nothing is written back. It reports the things a player reads as "dumb":
 *
 *  - oscillation   a moving body reverses its travel direction repeatedly (>= 4 reversals inside 3 s)
 *  - spins         a body whose facing turned by more than 2.4 rad within 0.2 s
 *  - stuck         a body whose state wants to travel (chase, flee, search, ...) nets < 0.3 m in 2 s
 *  - stacking      two living bodies whose centres are closer than 0.3 m (pair-samples, and per class pair)
 *  - sides         chasing infected near the courier: occupied 90 degree sectors and the widest empty arc
 *  - calm-near     calm civilians (not sheltering or hiding) with a living infected inside 5 m (ignoring a threat)
 *  - flee-toward   fleeing civilians who travelled more than 2 m towards the nearest infected within 2 s
 *  - step time     sim ms per tick (p50 / p95 / max) and the busiest tick
 *
 * Usage: node --import tsx/esm tools/qa/figure-ai/probe.ts --levels L1,L7 [--seed 1] [--passive] [--out test-results/figure-ai]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { runLevel, runnerLevels, type RunnerLevel } from '../../sim-runner/levels';
import { GroupProbe, type GroupReport } from './group';

type FigureClass = 'infected' | 'civilian' | 'ally' | 'survivor' | 'animal' | 'pet' | 'companion' | 'escort';
interface Track {
  cls: FigureClass;
  /** Position at the last 0.1 s sample and the displacement of the sample before it. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** Yaw at the last sample and the one before it. */
  yaw: number;
  yawBefore: number;
  flips: number[];
  oscillating: boolean;
  /** Anchor of the 2 s net-travel window. */
  ax: number;
  az: number;
  at: number;
  threatD: number;
  threatAt: number;
  fx: number;
  fz: number;
  tx: number;
  tz: number;
}
interface Finding {
  kind: 'oscillation' | 'stuck' | 'flee-toward';
  cls: FigureClass;
  id: number;
  archetype: string;
  state: string;
  tick: number;
  x: number;
  z: number;
  playerD: number;
}
export interface FigureProbeReport {
  level: string;
  seed: number;
  completed: boolean;
  /** The bot's run: mission seconds, deaths, damage taken, kills (fairness check before/after). */
  bot: { time: number; deaths: number; damageTaken: number; kills: number };
  ticks: number;
  simMs: { p50: number; p95: number; p99: number; max: number; busiestTick: number; busiestInfected: number };
  /** Sim ms per tick by living infected (0-9, 10-29, 30-59, 60+): step cost at equal load. Median and p95 are robust
   * against the one-off cost of a checkpoint restore after a bot death. */
  simMsByInfected: Record<string, { ticks: number; medianMs: number; p95Ms: number }>;
  figureSeconds: Record<string, number>;
  oscillation: Record<string, number>;
  /** Facing flips: yaw turned by more than 2.4 rad within 0.2 s (a body spinning on the spot). */
  spins: Record<string, number>;
  stuck: Record<string, number>;
  stackingPairSamples: Record<string, number>;
  sides: { samples: number; meanSectors: number; meanWidestGapDeg: number; oneSidedShare: number };
  calmNearInfectedSeconds: number;
  fleeTowardEvents: number;
  findings: Finding[];
  /** The people walking with the courier (group.ts). */
  group?: GroupReport;
}

const classOf = (e: EntitySnapshot): FigureClass | null => {
  if (e.id === 1 || e.corpse || e.hidden || e.pendingAdmission || e.health.current <= 0 || e.vehicle || e.passengerOf != null) return null;
  if (e.faction === 'infected')
    return e.infected && !e.infected.hidden && e.infected.state !== 'dead' && e.infected.recoverAt < 0 ? 'infected' : null;
  if (e.companion) return 'companion';
  if (e.escort) return 'escort';
  const c = e.civilian;
  if (!c) return null;
  if (c.state === 'down' || c.state === 'finished' || c.state === 'infected' || c.state === 'rising') return null;
  if (c.enclosureAnimal) return 'animal';
  if (c.pet) return 'pet';
  if (c.survivor) return 'survivor';
  if (c.ally) return 'ally';
  return 'civilian';
};
const stateOf = (e: EntitySnapshot): string => e.infected?.state ?? e.escort?.state ?? e.companion?.state ?? e.civilian?.state ?? '';
/** States in which a body is supposed to be covering ground. */
const travels = (cls: FigureClass, e: EntitySnapshot): boolean => {
  if (cls === 'infected')
    return (
      ['chase', 'attracted', 'search', 'migration', 'scatter'].includes(e.infected!.state) &&
      !e.infected!.vault &&
      !e.infected!.specialAttack
    );
  if (cls === 'civilian') return e.civilian!.state === 'flee';
  return false;
};
const bump = (o: Record<string, number>, k: string, n = 1) => (o[k] = (o[k] ?? 0) + n);

type Live = { e: EntitySnapshot; cls: FigureClass };
interface Probe {
  report: FigureProbeReport;
  tracks: Map<number, Track>;
  sectorSum: number;
  gapSum: number;
  oneSided: number;
}
const emptyReport = (level: string, seed: number): FigureProbeReport => ({
  level,
  seed,
  completed: false,
  bot: { time: 0, deaths: 0, damageTaken: 0, kills: 0 },
  ticks: 0,
  simMs: { p50: 0, p95: 0, p99: 0, max: 0, busiestTick: 0, busiestInfected: 0 },
  simMsByInfected: {},
  figureSeconds: {},
  oscillation: {},
  spins: {},
  stuck: {},
  stackingPairSamples: {},
  sides: { samples: 0, meanSectors: 0, meanWidestGapDeg: 0, oneSidedShare: 0 },
  calmNearInfectedSeconds: 0,
  fleeTowardEvents: 0,
  findings: [],
});
const newTrack = (cls: FigureClass, t: { x: number; z: number; yaw: number }, tick: number): Track => ({
  yaw: t.yaw,
  yawBefore: t.yaw,
  cls,
  x: t.x,
  z: t.z,
  dx: 0,
  dz: 0,
  flips: [],
  oscillating: false,
  ax: t.x,
  az: t.z,
  at: tick,
  threatD: -1,
  threatAt: tick,
  fx: 0,
  fz: 0,
  tx: 0,
  tz: 0,
});

function note(probe: Probe, kind: Finding['kind'], cls: FigureClass, e: EntitySnapshot, tick: number, p: { x: number; z: number }): void {
  const { findings } = probe.report;
  if (findings.filter(f => f.kind === kind && f.cls === cls).length >= 12) return;
  findings.push({
    kind,
    cls,
    id: e.id,
    archetype: e.archetype,
    state: stateOf(e),
    tick,
    x: +e.transform.x.toFixed(1),
    z: +e.transform.z.toFixed(1),
    playerD: +Math.hypot(e.transform.x - p.x, e.transform.z - p.z).toFixed(1),
  });
}

/** Oscillation and stuck windows of one body; returns its displacement since the last sample. */
function sampleMotion(probe: Probe, { e, cls }: Live, tr: Track, tick: number, p: { x: number; z: number }): void {
  const { report } = probe,
    t = e.transform,
    dx = t.x - tr.x,
    dz = t.z - tr.z,
    len = Math.hypot(dx, dz),
    prev = Math.hypot(tr.dx, tr.dz);
  // 0.05 m per 0.1 s = 0.5 m/s: both samples really travel, and the new one points back.
  if (len > 0.05 && prev > 0.05 && len < 3 && dx * tr.dx + dz * tr.dz < -0.5 * len * prev) tr.flips.push(tick);
  while (tr.flips.length && tick - tr.flips[0] > 180) tr.flips.shift();
  if (tr.flips.length >= 4) {
    if (!tr.oscillating) {
      tr.oscillating = true;
      bump(report.oscillation, cls);
      note(probe, 'oscillation', cls, e, tick, p);
    }
  } else if (!tr.flips.length) tr.oscillating = false;
  const turned = Math.atan2(Math.sin(t.yaw - tr.yawBefore), Math.cos(t.yaw - tr.yawBefore));
  if (Math.abs(turned) > 2.4) bump(report.spins, cls);
  tr.yawBefore = tr.yaw;
  tr.yaw = t.yaw;
  tr.x = t.x;
  tr.z = t.z;
  if (len > 0.01) {
    tr.dx = dx;
    tr.dz = dz;
  }
  if (!travels(cls, e) || len >= 3) {
    tr.ax = t.x;
    tr.az = t.z;
    tr.at = tick;
  } else if (tick - tr.at >= 120) {
    const playerD = Math.hypot(t.x - p.x, t.z - p.z);
    if (Math.hypot(t.x - tr.ax, t.z - tr.az) < 0.3 && (cls !== 'infected' || playerD > 3)) {
      bump(report.stuck, cls);
      note(probe, 'stuck', cls, e, tick, p);
    }
    tr.ax = t.x;
    tr.az = t.z;
    tr.at = tick;
  }
}

/** Calm beside an infected, and flight that travels towards the nearest infected. */
function sampleCivilian(probe: Probe, { e, cls }: Live, tr: Track, infected: Live[], tick: number, p: { x: number; z: number }): void {
  const { report } = probe,
    t = e.transform;
  let near = Infinity,
    nearest: { x: number; z: number } | null = null;
  for (const i of infected) {
    const d = Math.hypot(i.e.transform.x - t.x, i.e.transform.z - t.z);
    if (d < near) {
      near = d;
      nearest = i.e.transform;
    }
  }
  // People sheltering at a refuge or crouched at a hide spot are in the calm state too; they have reacted already.
  const anchor = e.civilian!.schedule?.[e.civilian!.scheduleStep ?? 0]?.anchor,
    reacted = anchor === 'refuge/shelter' || anchor === 'fight/hide' || anchor === 'refuge/enter';
  if (e.civilian!.state === 'calm' && !reacted && near < 5) report.calmNearInfectedSeconds += 0.1;
  if (!(e.civilian!.state === 'flee' && near < 12 && nearest)) {
    tr.threatD = -1;
    return;
  }
  if (tr.threatD < 0) {
    tr.threatD = near;
    tr.threatAt = tick;
    tr.fx = t.x;
    tr.fz = t.z;
    tr.tx = nearest.x;
    tr.tz = nearest.z;
  } else if (tick - tr.threatAt >= 120) {
    // Own travel over 2 s projected on the direction the threat was in: more than 2 m towards it.
    const ux = tr.tx - tr.fx,
      uz = tr.tz - tr.fz,
      ul = Math.hypot(ux, uz) || 1;
    if (((t.x - tr.fx) * ux + (t.z - tr.fz) * uz) / ul > 2) {
      report.fleeTowardEvents++;
      note(probe, 'flee-toward', cls, e, tick, p);
    }
    tr.threatD = -1;
  }
}

/** Stacking: centre distance below 0.3 m between two living bodies (0.5 s samples; a uniform grid keeps it linear). */
function sampleStacking(probe: Probe, live: Live[]): void {
  const cells = new Map<number, Live[]>();
  for (const l of live) {
    const key = Math.floor(l.e.transform.x) * 73856093 + Math.floor(l.e.transform.z) * 19349663;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(l);
  }
  for (const a of live) {
    const cx = Math.floor(a.e.transform.x),
      cz = Math.floor(a.e.transform.z);
    for (let ox = -1; ox <= 1; ox++)
      for (let oz = -1; oz <= 1; oz++)
        for (const b of cells.get((cx + ox) * 73856093 + (cz + oz) * 19349663) ?? []) {
          if (b.e.id <= a.e.id || Math.abs(a.e.transform.y - b.e.transform.y) > 1) continue;
          if (Math.hypot(a.e.transform.x - b.e.transform.x, a.e.transform.z - b.e.transform.z) < 0.3)
            bump(probe.report.stackingPairSamples, [a.cls, b.cls].sort().join('+'));
        }
  }
}

/** Sides: chasing/attacking infected within 8 m of the courier on foot (four or more). */
function sampleSides(probe: Probe, infected: Live[], player: EntitySnapshot): void {
  if (player.hidden || player.riding != null) return;
  const p = player.transform;
  const ring = infected.filter(
    i => ['chase', 'attack'].includes(i.e.infected!.state) && Math.hypot(i.e.transform.x - p.x, i.e.transform.z - p.z) < 8,
  );
  if (ring.length < 4) return;
  const angles = ring.map(i => Math.atan2(i.e.transform.z - p.z, i.e.transform.x - p.x)).sort((a, b) => a - b);
  let gap = angles[0] + 2 * Math.PI - angles[angles.length - 1];
  for (let i = 1; i < angles.length; i++) gap = Math.max(gap, angles[i] - angles[i - 1]);
  probe.report.sides.samples++;
  probe.sectorSum += new Set(angles.map(a => Math.floor(((a + Math.PI) / (Math.PI / 2)) % 4))).size;
  probe.gapSum += (gap * 180) / Math.PI;
  if (gap > Math.PI * 1.25) probe.oneSided++;
}

/** One 0.1 s sample of every living figure. */
function sample(probe: Probe, world: SimWorld): void {
  const player = world.entities.get(1);
  if (!player) return;
  const p = player.transform,
    tick = world.tick,
    { tracks, report } = probe;
  const live: Live[] = [],
    seen = new Set<number>();
  for (const e of world.entities.iterate()) {
    const cls = classOf(e);
    if (!cls) continue;
    live.push({ e, cls });
    seen.add(e.id);
  }
  for (const id of tracks.keys()) if (!seen.has(id)) tracks.delete(id);
  const infected = live.filter(l => l.cls === 'infected');
  for (const l of live) {
    bump(report.figureSeconds, l.cls, 0.1);
    const tr = tracks.get(l.e.id);
    if (!tr || tr.cls !== l.cls) {
      tracks.set(l.e.id, newTrack(l.cls, l.e.transform, tick));
      continue;
    }
    sampleMotion(probe, l, tr, tick, p);
    if (l.cls === 'civilian') sampleCivilian(probe, l, tr, infected, tick, p);
  }
  if (tick % 30 !== 0) return;
  sampleStacking(probe, live);
  sampleSides(probe, infected, player);
}

/** `passive`: the native route and objectives without player attacks or incoming damage (a quieter A/B for group movement). */
export async function probeLevel(level: RunnerLevel, seed: number, passive = false): Promise<FigureProbeReport> {
  const probe: Probe = { report: emptyReport(level, seed), tracks: new Map(), sectorSum: 0, gapSum: 0, oneSided: 0 },
    { report } = probe,
    times: number[] = [],
    byLoad: Record<string, number[]> = {};
  const group = new GroupProbe();
  let last = performance.now();
  const onTick = (world: SimWorld) => {
    const ms = performance.now() - last;
    times.push(ms);
    if (ms > report.simMs.max) {
      report.simMs.max = ms;
      report.simMs.busiestTick = world.tick;
      report.simMs.busiestInfected = world.systems.infected?.population.living ?? 0;
    }
    if (world.tick > 5) {
      const living = world.systems.infected?.population.living ?? 0,
        key = living < 10 ? '0-9' : living < 30 ? '10-29' : living < 60 ? '30-59' : '60+';
      (byLoad[key] ??= []).push(ms);
    }
    if (world.tick % 6 === 0) {
      sample(probe, world);
      group.sample(world);
    }
    last = performance.now();
  };
  const run = await runLevel(level, 'complete', seed, undefined, 'auto', undefined, undefined, 0, {
    onTick,
    ...(passive ? { passive: true } : {}),
  });
  times.sort((a, b) => a - b);
  report.completed = run.completed;
  report.bot = { time: Math.round(run.time), deaths: run.deaths, damageTaken: Math.round(run.damageTaken), kills: run.kills };
  report.ticks = times.length;
  report.simMs.p50 = +(times[Math.floor(times.length * 0.5)] ?? 0).toFixed(3);
  report.simMs.p95 = +(times[Math.floor(times.length * 0.95)] ?? 0).toFixed(3);
  report.simMs.p99 = +(times[Math.floor(times.length * 0.99)] ?? 0).toFixed(3);
  report.simMs.max = +report.simMs.max.toFixed(2);
  for (const [key, list] of Object.entries(byLoad)) {
    list.sort((a, b) => a - b);
    report.simMsByInfected[key] = {
      ticks: list.length,
      medianMs: +list[Math.floor(list.length * 0.5)].toFixed(4),
      p95Ms: +list[Math.floor(list.length * 0.95)].toFixed(4),
    };
  }
  if (report.sides.samples) {
    report.sides.meanSectors = +(probe.sectorSum / report.sides.samples).toFixed(2);
    report.sides.meanWidestGapDeg = +(probe.gapSum / report.sides.samples).toFixed(0);
    report.sides.oneSidedShare = +(probe.oneSided / report.sides.samples).toFixed(2);
  }
  for (const k of Object.keys(report.figureSeconds)) report.figureSeconds[k] = Math.round(report.figureSeconds[k]);
  report.calmNearInfectedSeconds = Math.round(report.calmNearInfectedSeconds);
  report.group = group.finish();
  return report;
}

if (process.argv[1]?.endsWith('probe.ts')) {
  const { values } = parseArgs({
    options: {
      levels: { type: 'string', default: 'L1' },
      seed: { type: 'string', default: '1' },
      out: { type: 'string', default: 'test-results/figure-ai' },
      passive: { type: 'boolean', default: false },
    },
  });
  const levels = values.levels === 'all' ? [...runnerLevels] : (values.levels!.split(',') as RunnerLevel[]);
  await mkdir(values.out!, { recursive: true });
  for (const level of levels) {
    const started = performance.now();
    const report = await probeLevel(level, Number(values.seed), values.passive);
    await writeFile(`${values.out}/${level}.json`, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ ...report, findings: report.findings.length, wallS: Math.round((performance.now() - started) / 1000) }));
  }
  process.exit(0);
}
