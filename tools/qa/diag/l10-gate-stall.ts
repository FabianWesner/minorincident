// Diagnostic: L10 native probe (same policy as qa:accept) that logs living infected within 90 m of the courier every 5 s.
// Usage: node --import tsx/esm tools/qa/diag/l10-gate-stall.ts <low|high> <stationary|complete> [fromSecond]
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { emptyInput } from '../../../src/input/InputFrame';

const tier = (process.argv[2] ?? 'low') as 'low' | 'high', policy = process.argv[3] ?? 'stationary', from = Number(process.argv[4] ?? 0);
const campaign = preset('L10-default'); campaign.settings.quality = tier;
const t0 = Date.now();
const r = await runLevel('L10', 'complete', 1, policy === 'stationary' ? 1800 : undefined, 'auto', campaign, undefined, 0, {
  quality: tier, passive: policy === 'stationary', passiveHoldSeconds: 240,
  beforeBegin: world => {
    if (policy === 'stationary') {
      const applyInput = world.applyInput.bind(world);
      world.applyInput = (frame, scheme) => applyInput(world.missions!.state.states['charge-active'] ? emptyInput() : frame, scheme);
    }
    let peak = 0;
    if (process.env.TRACE_SPAWNS) {
      const ai = world.infected!, spawn = ai.spawn.bind(ai);
      ai.spawn = ((...args: Parameters<typeof ai.spawn>) => {
        const id = spawn(...args);
        const alive = ai.active.filter(e => e.health.current > 0 && !e.corpse && !e.infected?.pursuit).length, budgeted = ai.active.filter(e => !e.corpse && !e.infected?.pursuit && (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0)).length, downed = ai.active.filter(e => e.health.current <= 0 && !e.corpse).map(e => `${e.id}:${e.infected?.recoverAt}`);
        if (alive >= Number(process.env.TRACE_SPAWNS) && !world.missions!.state.states['charge-active'])
          console.log(JSON.stringify({ spawn: id, s: Math.round(world.tick / 60), alive, budgeted, downed, a: args[0], stack: new Error().stack!.split('\n').slice(2, 6).map(l => l.trim().replace(/\(.*\/src\//, '(src/')) }));
        return id;
      }) as typeof ai.spawn;
    }
    world.events.on('sim.tick', () => {
      if (process.env.TRACE_ID && world.tick % 60 === 0 && world.tick >= from * 60) {
        const e = world.entities.get(Number(process.env.TRACE_ID));
        console.log(JSON.stringify({ traceId: process.env.TRACE_ID, s: world.tick / 60, exists: !!e, active: !!e && world.infected!.active.includes(e), pool: !!e && world.infected!.pool.includes(e), hp: e?.health.current, rec: e?.infected?.recoverAt, corpse: e?.corpse, hidden: e?.hidden, ihidden: e?.infected?.hidden, st: e?.infected?.state, at: e ? [Math.round(e.transform.x), Math.round(e.transform.z)] : null }));
      }
      // L10-04 census as the acceptance observer counts it (living, not corpse, not the Mega), outside the charge.
      const alive = world.infected!.active.filter(e => e.health.current > 0 && !e.corpse && !e.infected?.pursuit);
      if (process.env.TRACE_JOINS) {
        const ids = new Set(alive.map(e => e.id)), last = (world as unknown as { __alive?: Set<number> }).__alive ?? new Set<number>();
        for (const e of alive) if (!last.has(e.id) && alive.length >= Number(process.env.TRACE_JOINS)) console.log(JSON.stringify({ join: e.id, s: Math.round(world.tick / 60), alive: alive.length, a: e.archetype, reg: e.infected!.cureRegion, downs: e.infected!.downs, revived: e.infected!.revived, knock: e.infected!.knockdowns, pending: e.pendingAdmission, hp: e.health.current }));
        (world as unknown as { __alive?: Set<number> }).__alive = ids;
      }
      if (!world.missions!.state.states['charge-active'] && alive.length > peak) {
        peak = alive.length;
        const p = world.entities.get(1)!.transform;
        const ch = world.chunks as unknown as { inactiveLiving: Map<string, number>; loaded: Set<string>; sleepingInfectedNear(p: unknown): number } | null;
        console.log(JSON.stringify({ peak, sleepNear: (world.chunks as unknown as { sleepingInfectedNear(p: unknown): number }).sleepingInfectedNear(p), sleepAll: ch ? [...ch.inactiveLiving].map(([k, v]) => `${k}${ch.loaded.has(k) ? "*" : ""}:${v}`) : null, t: world.tick, s: Math.round(world.tick / 60), p: [Math.round(p.x), Math.round(p.z)], who: alive.map(e => `${e.id}:${e.archetype.slice(9)}:${e.infected!.cureRegion ?? '-'}:${e.infected!.state}:${Math.round(Math.hypot(e.transform.x - p.x, e.transform.z - p.z))}`) }));
      }
      if (world.tick % 300 !== 0 || world.tick < from * 60) return;
      const p = world.entities.get(1)!;
      const px = p.transform.x, pz = p.transform.z;
      const enc = world.l10Encounters as unknown as { state: Record<string, unknown> } | undefined;
      const rows: unknown[] = [];
      for (const e of world.infected!.active) {
        if (e.health.current <= 0 || e.corpse) continue;
        const d = Math.hypot(e.transform.x - px, e.transform.z - pz);
        if (d > 90) continue;
        const i = e.infected!;
        rows.push({ id: e.id, a: e.archetype, reg: i.cureRegion, st: i.state, x: +e.transform.x.toFixed(1), z: +e.transform.z.toFixed(1), d: +d.toFixed(1), tgt: i.targetId, heard: i.heardTargetId, pt: i.pressureTarget, prov: i.provoked, path: i.path?.length, pi: i.pathIndex, pr: i.pathRetryAt, goal: i.goal, dx: +(i.dx ?? 0).toFixed(2), dz: +(i.dz ?? 0).toFixed(2), terr: i.territory, scr: i.scripted, inv: i.investigate, until: i.until, au: i.activeUntil, sp: i.speed, emerg: !!e.emerging, vault: i.vault, ba: i.breachApproach });
      }
      console.log(JSON.stringify({ t: world.tick, s: Math.round(world.tick / 60), p: [+px.toFixed(1), +pz.toFixed(1)], hp: p.health.current, charge: !!world.missions!.state.states["charge-active"], installed: !!world.missions!.state.states["cure-installed"], aliveAll: world.infected!.active.filter(e => e.health.current > 0 && !e.corpse).length, sleepNear: world.chunks?.sleepingInfectedNear(p.transform), cap: world.infected!.director.cap, count: world.infected!.director.count, reserved: world.infected!.director.reserved, pool: world.infected!.pool.length, gates: enc?.state.roadblockGates, dism: enc?.state.roadblockDismounted, n: rows.length, rows }));
    });
  },
});
console.log(JSON.stringify({ done: r.outcome, time: r.time, deaths: r.deaths, furthest: r.furthestObjective, blocker: r.blocker, wall: (Date.now() - t0) / 1000 }));
