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
    world.events.on('sim.tick', () => {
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
      console.log(JSON.stringify({ t: world.tick, s: Math.round(world.tick / 60), p: [+px.toFixed(1), +pz.toFixed(1)], hp: p.health.current, gates: enc?.state.roadblockGates, dism: enc?.state.roadblockDismounted, n: rows.length, rows }));
    });
  },
});
console.log(JSON.stringify({ done: r.outcome, time: r.time, deaths: r.deaths, furthest: r.furthestObjective, blocker: r.blocker, wall: (Date.now() - t0) / 1000 }));
