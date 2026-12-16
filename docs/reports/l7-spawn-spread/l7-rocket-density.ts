import '../../src/levels/install';
import { runLevel } from '../sim-runner/levels';
import { l7EncountersOf } from '../../src/levels/L7/services';
import type { SimWorld } from '../../src/sim/root/SimWorld';

const seed = Number(process.argv[2] ?? 1);
const kills = new Map<number, number>();
const rockets = new Map<number, { x: number; z: number; tick: number }>();
const actions = new Set<string>();
const deathsAt: unknown[] = [];
const releases: Record<string, number> = {};
const releaseDist: number[] = [];
const reached = new Set<number>();
const reach: Record<string, number> = {};
const killLog: { attackId: number; tick: number }[] = [];
let attached: SimWorld | null = null;
const positions = new Map<number, { x: number; z: number }>();
let encounters: ReturnType<typeof l7EncountersOf> | undefined;
const t0 = Date.now();
const report = await runLevel('L7', 'complete', seed, undefined, 'auto', undefined, undefined, 0, {
  onTick: w => {
    if (attached !== w) {
      attached = w;
      w.events.on('combat.exploded', e => {
        if (e.type === 'combat.exploded' && e.sourceId === 1) rockets.set(e.attackId, { ...e.position, tick: e.tick });
      });
      w.events.on('player.died', () => {
        const pl = w.entities.get(1)!.transform;
        deathsAt.push({ t: Math.round(w.tick / 60), x: Math.round(pl.x), z: Math.round(pl.z), near: w.systems.infected!.active.filter(e => e.health.current > 0 && Math.hypot(e.transform.x - pl.x, e.transform.z - pl.z) < 8).map(e => e.infected?.pack).join(',') });
      });
      w.events.on('combat.kill', e => {
        if (e.type !== 'combat.kill' || e.sourceId !== 1 || !/rocket/.test(e.actionId)) return;
        actions.add(e.actionId);
        killLog.push({ attackId: e.attackId, tick: e.tick });
      });
    }
    if (!(w as any).__wrapped) {
      (w as any).__wrapped = true;
      const ai = w.systems.infected!, orig = ai.release.bind(ai);
      ai.release = ((e: any, ...rest: any[]) => {
        const k = `${e.infected?.pack}`;
        const d = Math.hypot(e.transform.x - w.entities.get(1)!.transform.x, e.transform.z - w.entities.get(1)!.transform.z);
        releases[k] = (releases[k] ?? 0) + 1;
        releaseDist.push(Math.round(d));
        return orig(e, ...rest);
      }) as typeof ai.release;
    }
    {
      const pl = w.entities.get(1)!.transform;
      const prev = positions.get(Math.floor((w.tick - 60) / 10) * 10);
      for (const e of w.systems.infected!.active) {
        const pack = e.infected?.pack ?? 0;
        if (pack < 701 || pack > 714 || reached.has(e.id) || e.health.current <= 0) continue;
        const dx = e.transform.x - pl.x, dz = e.transform.z - pl.z;
        if (Math.hypot(dx, dz) > Number(process.env.REACH ?? 6)) continue;
        reached.add(e.id);
        // Relative to the courier's travel over the last second (front = where she is heading).
        let hx = prev ? pl.x - prev.x : -1, hz = prev ? pl.z - prev.z : 0;
        const hl = Math.hypot(hx, hz);
        if (hl < 0.5) { hx = -1; hz = 0; } else { hx /= hl; hz /= hl; }
        const along = dx * hx + dz * hz, side = dx * -hz + dz * hx;
        const q = Math.abs(along) >= Math.abs(side) ? (along > 0 ? 'front' : 'back') : side > 0 ? 'right' : 'left';
        reach[q] = (reach[q] ?? 0) + 1;
      }
    }
    if (w.tick % 10 === 0) {
      const p = w.entities.get(1)!.transform;
      positions.set(w.tick, { x: p.x, z: p.z });
    }
    encounters = l7EncountersOf(w);
  },
});
const perRocket = [...rockets.entries()].map(([id, r]) => killLog.filter(k => k.attackId === id || (k.tick >= r.tick && k.tick <= r.tick + 2)).length);
const streetRockets = [...rockets.entries()].filter(([, r]) => r.x > -20).map(([id, r]) => killLog.filter(k => k.attackId === id || (k.tick >= r.tick && k.tick <= r.tick + 2)).length);
const rawArrivals = encounters?.state.arrivals.length;
const sectors: Record<string, number> = { ahead: 0, behind: 0, north: 0, south: 0 };
const dists: number[] = [];
const octants: Record<string, number> = {};
for (const a of [...new Map((encounters?.state.arrivals ?? []).map(a => [`${a.group}:${a.id}`, a])).values()]) {
  const p = positions.get(Math.floor(a.tick / 10) * 10);
  if (!p) continue;
  const dx = a.x - p.x, dz = a.z - p.z;
  dists.push(Math.hypot(dx, dz));
  // The route runs west (−x) then along z; classify by the dominant axis relative to the courier.
  if (Math.abs(dx) >= Math.abs(dz)) sectors[dx < 0 ? 'ahead' : 'behind']++;
  else sectors[dz < 0 ? 'north' : 'south']++;
  const oct = ['W', 'SW', 'S', 'SE', 'E', 'NE', 'N', 'NW'][(Math.round(Math.atan2(dz, -dx) / (Math.PI / 4)) + 8) % 8]!;
  octants[oct] = (octants[oct] ?? 0) + 1;
}
// Bulk: neighbours within 6 m (rocket radius) of each arrival, same group, admitted within 60 ticks.
const arr = [...new Map((encounters?.state.arrivals ?? []).map(a => [`${a.group}:${a.id}`, a])).values()];
const bulk = arr.map(a => arr.filter(b => b !== a && b.group === a.group && Math.abs(b.tick - a.tick) <= 60 && Math.hypot(b.x - a.x, b.z - a.z) <= 6).length);
const avg = (v: number[]) => (v.length ? +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(2) : 0);
const groups = [...new Set(arr.map(a => a.group))].map(g => [g, arr.filter(a => a.group === g).length]);
console.log(JSON.stringify({
  seed, outcome: report.outcome, time: report.time, deaths: report.deaths, kills: report.kills, wallS: Math.round((Date.now() - t0) / 1000),
  rockets: perRocket.length, actions: [...actions], streetKillsPerRocket: { n: streetRockets.length, avg: avg(streetRockets), max: Math.max(0, ...streetRockets) }, killsPerRocket: { avg: avg(perRocket), max: Math.max(0, ...perRocket), hist: perRocket },
  arrivals: arr.length, rawArrivals, rocketKills: killLog.length, groups, reachDirection: reach, deathsAt, timeline: report.objectiveTimeline.map(o => `${o.id}@${Math.round(o.t)}`), releases, releaseDistAvg: avg(releaseDist), spawnDist: { avg: avg(dists), min: Math.min(...dists) }, neighboursWithin6m: { avg: avg(bulk), max: Math.max(0, ...bulk) },
}));
