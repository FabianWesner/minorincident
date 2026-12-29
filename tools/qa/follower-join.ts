/**
 * Follower join measurement (PO 12-17: "When I find a survivor, they always walk extremely slow until they reach me, then
 * they walk with my speed"). Native, no browser, the level's complete bot by input only. Every person who becomes a
 * following survivor during the run (survivor.mode 'follow' with foundAt after the start) is tracked from that tick:
 * the time until it first stands within `--reach` m (default 5, the band edge) of the courier, its mean speed in that
 * phase next to the courier's, and its mean speed over the first 0.5 s and 1 s.
 * Usage: npx tsx tools/qa/follower-join.ts <level> [seed] [maxSeconds] [--trace] [--pause=S]
 */
import { runLevel } from '../sim-runner/levels';
import { isLevelId } from '../../src/sim/level/levelRegistry';
import { LevelRunStopped } from '../sim-runner/load';
import { dHypot } from '../../src/core/deterministicMath';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { followerInCombat } from '../../src/sim/followers/pace';

const args = process.argv.slice(2).filter(a => !a.startsWith('--')),
  trace = process.argv.includes('--trace');
const level = args[0];
if (!isLevelId(level)) throw new Error('Usage: follower-join.ts <level> [seed] [maxSeconds] [--trace] [--pause=S]');
const seed = Number(args[1] ?? 1),
  maxSeconds = Number(args[2] ?? 600),
  reachM = 5,
  /** `--pause=S`: the courier stands S seconds after every join (a player listening to the radio line), then the bot goes on. */
  pauseS = Number(process.argv.find(a => a.startsWith('--pause='))?.slice(8) ?? 0);
let holdUntil = -1,
  patched = false;
interface Join {
  id: number;
  key: string;
  from: number;
  startGap: number;
  ticks: number;
  path: number;
  courier: number;
  early: number[];
  reached?: number;
  last: { x: number; z: number };
  trace: string[];
  win: { f: number; c: number };
}
const joins = new Map<number, Join>(),
  known = new Set<number>();
/** Whole-escort pace: every following survivor on every tick the courier moves (> 0.8 m/s), split calm/combat. */
const escort = {
  calm: { ticks: 0, follower: 0, courier: 0, gapSum: 0, over5: 0, cover: 0 },
  combat: { ticks: 0, follower: 0, courier: 0, gapSum: 0, over5: 0, cover: 0 },
  maxGap: 0,
  maxGapCalm: 0,
};
const prevPos = new Map<number, { x: number; z: number; tick: number }>();
/** Stalls: a follower under 1 m/s while the courier moves over 3 m/s, for more than 1 s (run length per follower). */
const stallRun = new Map<number, { ticks: number; at: string }>(),
  stalls: { key: string; atS: number; seconds: number; at: string; gapM: number; why: string }[] = [];
const endStall = (world: SimWorld, id: number, key: string, gapM: number) => {
  const run = stallRun.get(id);
  if (run && run.ticks > 60) stalls.push({ key, atS: +((world.tick - run.ticks - start) / 60).toFixed(1), seconds: +(run.ticks / 60).toFixed(2), at: run.at, gapM: +gapM.toFixed(1), why: '' });
  stallRun.delete(id);
};
let start = -1,
  courierLast: { x: number; z: number } | undefined;
const onTick = (world: SimWorld) => {
  const player = world.entities.get(1);
  if (!player) return;
  const p = player.transform;
  if (start < 0) start = world.tick;
  if (!patched && pauseS > 0) {
    patched = true;
    const apply = world.applyInput.bind(world);
    world.applyInput = (frame, scheme) => apply(world.tick < holdUntil ? { ...frame, move: { x: 0, z: 0 } } : frame, scheme);
  }
  for (const e of world.entities.iterate()) {
    const s = e.civilian?.survivor;
    if (!s || s.mode !== 'follow' || known.has(e.id) || e.hidden || e.health.current <= 0) continue;
    known.add(e.id);
    // Followers present from the level start (a carried group) are not joins.
    if (world.tick - start < 5) continue;
    if (pauseS > 0) holdUntil = world.tick + Math.round(pauseS * 60);
    joins.set(e.id, {
      id: e.id,
      key: s.key,
      from: world.tick,
      startGap: dHypot(e.transform.x - p.x, e.transform.z - p.z),
      ticks: 0,
      path: 0,
      courier: 0,
      early: [],
      last: { x: e.transform.x, z: e.transform.z },
      trace: [],
      win: { f: 0, c: 0 },
    });
  }
  const cstepNow = courierLast ? dHypot(p.x - courierLast.x, p.z - courierLast.z) * 60 : 0;
  for (const e of world.entities.iterate()) {
    const s = e.civilian?.survivor;
    if (!s || s.mode !== 'follow' || e.hidden || e.health.current <= 0 || e.passengerOf !== undefined) {
      prevPos.delete(e.id);
      continue;
    }
    const prev = prevPos.get(e.id);
    prevPos.set(e.id, { x: e.transform.x, z: e.transform.z, tick: world.tick });
    if (prev && prev.tick === world.tick - 1 && cstepNow <= 12) {
      const moved = dHypot(e.transform.x - prev.x, e.transform.z - prev.z) * 60,
        g = dHypot(e.transform.x - p.x, e.transform.z - p.z);
      if (cstepNow > 3 && moved < 1 && g > 3) {
        const run = stallRun.get(e.id) ?? { ticks: 0, at: '' };
        run.ticks++;
        if (run.ticks === 61)
          run.at = `${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} courier ${p.x.toFixed(1)},${p.z.toFixed(1)} state=${e.civilian!.state} cover=${s.cover} story=${e.civilian!.story?.clip ?? '-'} combat=${followerInCombat(world, e)}`;
        stallRun.set(e.id, run);
      } else endStall(world, e.id, s.key, g);
    }
    if (!prev || prev.tick !== world.tick - 1 || cstepNow <= 0.8 || cstepNow > 12) continue;
    const join = joins.get(e.id);
    if (join && world.tick - join.from < 120) continue; // the first 2 s after a join are the join phase
    const gap = dHypot(e.transform.x - p.x, e.transform.z - p.z),
      fstep = dHypot(e.transform.x - prev.x, e.transform.z - prev.z) * 60,
      bucket = followerInCombat(world, e) ? escort.combat : escort.calm;
    if (fstep > 12) continue;
    bucket.ticks++;
    bucket.follower += fstep;
    bucket.courier += cstepNow;
    bucket.gapSum += gap;
    if (gap > 5) bucket.over5++;
    if (s.cover) bucket.cover++;
    escort.maxGap = Math.max(escort.maxGap, gap);
    if (bucket === escort.calm) escort.maxGapCalm = Math.max(escort.maxGapCalm, gap);
  }
  for (const j of joins.values()) {
    if (j.ticks >= 1200 || (j.reached !== undefined && !trace)) continue;
    const e = world.entities.get(j.id);
    if (!e || e.health.current <= 0 || e.civilian?.survivor?.mode !== 'follow') {
      j.ticks = 1200;
      continue;
    }
    const f = e.transform,
      step = dHypot(f.x - j.last.x, f.z - j.last.z),
      cstep = courierLast ? dHypot(p.x - courierLast.x, p.z - courierLast.z) : 0;
    j.last = { x: f.x, z: f.z };
    j.ticks++;
    if (j.reached === undefined) {
      j.path += step;
      j.courier += cstep;
      if (j.early.length < 60) j.early.push(step * 60);
      if (dHypot(f.x - p.x, f.z - p.z) <= reachM) j.reached = j.ticks;
    }
    j.win.f += step;
    j.win.c += cstep;
    if (trace && j.ticks % 30 === 0 && j.ticks <= 600) {
      j.trace.push(`${(j.ticks / 60).toFixed(1)}s f${(j.win.f * 2).toFixed(1)} c${(j.win.c * 2).toFixed(1)} gap${dHypot(f.x - p.x, f.z - p.z).toFixed(1)}`);
      j.win = { f: 0, c: 0 };
    }
  }
  courierLast = { x: p.x, z: p.z };
};
const report = await runLevel(level, 'complete', seed, maxSeconds, 'auto', undefined, undefined, 0, {
  onTick,
  stopWhen: world => start >= 0 && world.tick - start > maxSeconds * 60,
}).catch(error => {
  if (error instanceof LevelRunStopped) return undefined;
  throw error;
});
const rows = [...joins.values()].map(j => {
  const ticks = j.reached ?? j.ticks,
    mean = (k: number) => +(j.early.slice(0, k).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(k, j.early.length))).toFixed(2);
  return {
    key: j.key,
    atS: +((j.from - start) / 60).toFixed(1),
    startGapM: +j.startGap.toFixed(2),
    toReachS: j.reached === undefined ? null : +(ticks / 60).toFixed(2),
    meanMs: +((j.path * 60) / Math.max(1, ticks)).toFixed(2),
    courierMs: +((j.courier * 60) / Math.max(1, ticks)).toFixed(2),
    first0_5s: mean(30),
    first1s: mean(60),
    trace: trace ? j.trace.join(' | ') : undefined,
  };
});
for (const row of rows) console.log(JSON.stringify(row));
const far = rows.filter(r => r.startGapM > reachM && r.toReachS !== null);
const avg = (xs: number[]) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : null);
console.log(
  JSON.stringify({
    level,
    seed,
    outcome: report?.outcome ?? 'stopped',
    joins: rows.length,
    farJoins: far.length,
    meanToReachS: avg(far.map(r => r.toReachS!)),
    meanJoinMs: avg(far.map(r => r.meanMs)),
    meanCourierMs: avg(far.map(r => r.courierMs)),
    meanFirst0_5s: avg(far.map(r => r.first0_5s)),
  }),
);
const phase = (b: typeof escort.calm) => ({
  followerTicks: b.ticks,
  followerMs: +(b.follower / Math.max(1, b.ticks)).toFixed(2),
  courierMs: +(b.courier / Math.max(1, b.ticks)).toFixed(2),
  meanGapM: +(b.gapSum / Math.max(1, b.ticks)).toFixed(2),
  over5Share: +(b.over5 / Math.max(1, b.ticks)).toFixed(3),
  coverShare: +(b.cover / Math.max(1, b.ticks)).toFixed(3),
});
for (const stall of stalls) console.log(JSON.stringify({ stall }));
console.log(JSON.stringify({ escort: { calm: phase(escort.calm), combat: phase(escort.combat), maxGapM: +escort.maxGap.toFixed(2), maxGapCalmM: +escort.maxGapCalm.toFixed(2), stalls: stalls.length } }));
