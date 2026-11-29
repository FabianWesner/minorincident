/**
 * L10 retry spawn-camping probe (lane c8, 2026-11-29). Runs the native complete route, forces one
 * mortal death per corridor set piece while the courier is engaged there, and logs every infected
 * within 40 m of the courier for the first 10 s after each respawn (natural deaths are logged too).
 *
 *   npx tsx tools/qa/l10-retry-camp.ts --tier high --out /tmp/camp-high.json
 */
import { writeFileSync } from 'node:fs';
import { SimPhase } from '../../src/core/EventBus';
import { preset } from '../../src/sim/progression/Campaign';
import type { SimWorld } from '../../src/sim/world/SimWorld';
import { runLevel } from '../sim-runner/levels';

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
const window = Number(arg('window', '10')) * 60;
const tier = arg('tier', 'high') as 'high' | 'low', out = arg('out', ''), seed = Number(arg('seed', '1'));
const forced = arg('force', 'quarantine-gate:3010:95,corridor-line:3180:95,burning-convoy:3260:95,dark-underpass:3390:74,field-hospital:3502:95')
  .split(',').filter(Boolean).map(s => { const [id, x, z] = s.split(':'); return { id, x: Number(x), z: Number(z), done: false }; });

interface Sample { t: number; hp: number; pos: [number, number]; anchorNear: number; carriedLeft: number; near: { id: number; arch: string; d: number; fresh: boolean; chasing: boolean }[] }
interface Retry { cause: string; diedAt: { x: number; z: number }; diedTick: number; checkpoint: string | null; respawnAt: { x: number; z: number }; hpStart: number; samples: Sample[]; minHp: number; within40Max: number; freshWithin40Max: number; minDist: number | null; damageTaken10s: number; diedAgainWithin10s: boolean; carriedAtRespawn: number; readmitted: { id: number; arch: string; dAnchor: number; dCourier: number; t: number }[]; anchorWithin40Max: number; killers: { arch: string; amount: number; readmitted: boolean }[] }
const hits: { tick: number; source: number; arch: string; amount: number }[] = [];
const retries: Retry[] = [];
let pending: { cause: string; at: { x: number; z: number }; tick: number } | null = null;
let current: { retry: Retry; start: number; known: Set<number>; pendingCarried: Set<string> } | null = null;
let lastKillers: Retry['killers'] = [];
const readmittedIds = new Set<number>();
const carried = (w: SimWorld) => (w.l10Encounters as unknown as { carried: Map<string, unknown> }).carried;

const alive = (w: SimWorld) => [...w.entities.iterate()].filter(e => e.infected && !e.corpse && !e.hidden && e.health.current > 0);
const campaign = preset('L10-default'); campaign.settings.quality = tier;
const report = await runLevel('L10', 'complete', seed, undefined, 'auto', campaign, undefined, 0, {
  quality: tier,
  beforeBegin: world => {
    world.events.on('player.died', () => {
      const p = world.entities.get(1)!.transform;
      if (current) current.retry.diedAgainWithin10s = world.tick - current.start <= 600;
      pending ??= { cause: 'natural', at: { x: p.x, z: p.z }, tick: world.tick };
      lastKillers = hits.filter(h => h.tick >= world.tick - 300).slice(-6).map(h => ({ arch: h.arch, amount: h.amount, readmitted: readmittedIds.has(h.source) }));
    }, SimPhase.cleanup);
    world.events.on('combat.hit', e => { if (e.type === 'combat.hit' && e.targetId === 1 && (e.amount ?? 0) > 0) hits.push({ tick: e.tick, source: e.sourceId, arch: world.entities.get(e.sourceId)?.archetype ?? '?', amount: Math.round(e.amount ?? 0) }); });
    world.events.on('player.respawned', () => {
      if (retries.length) retries.at(-1)!.killers = lastKillers;
      const player = world.entities.get(1)!, p = player.transform;
      const retry: Retry = { cause: pending?.cause ?? 'unknown', diedAt: pending?.at ?? { x: NaN, z: NaN }, diedTick: pending?.tick ?? -1, checkpoint: world.missions?.state.checkpoint ?? null,
        respawnAt: { x: p.x, z: p.z }, hpStart: player.health.current, samples: [], minHp: player.health.current, within40Max: 0, freshWithin40Max: 0, minDist: null, damageTaken10s: 0, diedAgainWithin10s: false, carriedAtRespawn: carried(world).size, readmitted: [], anchorWithin40Max: 0, killers: [] };
      pending = null; retries.push(retry);
      current = { retry, start: world.tick, known: new Set(alive(world).map(e => e.id)), pendingCarried: new Set(carried(world).keys()) };
    }, SimPhase.cleanup);
  },
  onTick: world => {
    const player = world.entities.get(1)!, p = player.transform;
    if (current) {
      const dt = world.tick - current.start, r = current.retry;
      if (dt > window) current = null;
      else {
        r.minHp = Math.min(r.minHp, player.health.current);
        for (const key of [...current.pendingCarried]) if (!carried(world).has(key)) {
          current.pendingCarried.delete(key);
          const id = world.l10Encounters!.state.spawned[key], e = world.entities.get(id); if (!e) continue;
          readmittedIds.add(id); r.readmitted.push({ id, arch: e.archetype, dAnchor: Math.round(Math.hypot(e.transform.x - r.respawnAt.x, e.transform.z - r.respawnAt.z)), dCourier: Math.round(Math.hypot(e.transform.x - p.x, e.transform.z - p.z)), t: dt / 60 });
        }
        if (dt % 30 === 0) {
          const near = alive(world).map(e => ({ id: e.id, arch: e.archetype, d: Math.round(Math.hypot(e.transform.x - p.x, e.transform.z - p.z) * 10) / 10, fresh: !current!.known.has(e.id), chasing: e.infected!.targetId === 1 || e.infected!.l1?.targetId === 1 }))
            .filter(e => e.d <= 40).sort((a, b) => a.d - b.d);
          const anchorNear = alive(world).filter(e => Math.hypot(e.transform.x - r.respawnAt.x, e.transform.z - r.respawnAt.z) <= 40).length;
          r.anchorWithin40Max = Math.max(r.anchorWithin40Max, anchorNear);
          r.samples.push({ t: dt / 60, hp: Math.round(player.health.current), pos: [Math.round(p.x), Math.round(p.z)], anchorNear, carriedLeft: carried(world).size, near });
          r.within40Max = Math.max(r.within40Max, near.length); r.freshWithin40Max = Math.max(r.freshWithin40Max, near.filter(e => e.fresh).length);
          if (near.length) r.minDist = Math.min(r.minDist ?? Infinity, near[0].d);
        }
        r.damageTaken10s = Math.round(r.hpStart - r.minHp);
      }
    }
    if (player.health.current <= 0 || world.missions?.state.phase !== 'playing') return;
    for (const f of forced) {
      if (f.done || Math.hypot(p.x - f.x, p.z - f.z) > 25) continue;
      const engaged = alive(world).filter(e => Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 12).length;
      if (engaged < 2) continue;
      f.done = true; pending = { cause: `forced:${f.id}`, at: { x: p.x, z: p.z }, tick: world.tick };
      world.player!.damage(100000, world.tick, true);
      break;
    }
  },
});
const summary = retries.map(r => ({ cause: r.cause, checkpoint: r.checkpoint, diedAt: [Math.round(r.diedAt.x), Math.round(r.diedAt.z)], respawnAt: [Math.round(r.respawnAt.x), Math.round(r.respawnAt.z)], carried: r.carriedAtRespawn, readmitted: r.readmitted.length, readmittedNear40: r.readmitted.filter(a => a.dCourier <= 40).length, anchorWithin40Max: r.anchorWithin40Max, within40Max: r.within40Max, freshWithin40Max: r.freshWithin40Max, minDist: r.minDist, damageTaken10s: r.damageTaken10s, diedAgainWithin10s: r.diedAgainWithin10s, killers: r.killers.map(k => `${k.arch.replace('infected.', '')}${k.readmitted ? '*' : ''}:${k.amount}`).join(' ') }));
console.log(JSON.stringify({ tier, seed, completed: report.completed, time: report.time, deaths: report.deaths, outcome: report.outcome }, null, 0));
for (const s of summary) console.log(JSON.stringify(s));
if (out) writeFileSync(out, JSON.stringify({ tier, seed, report: { completed: report.completed, time: report.time, deaths: report.deaths, outcome: report.outcome }, retries }, null, 1));
