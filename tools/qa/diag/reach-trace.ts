/** Lane diagnostic: trace one infected's position/state and its body-clear nav cell every 30 ticks on the accept probe's route.
 * Usage: node --import tsx/esm tools/qa/diag/reach-trace.ts L7 low 323 [fromTick] [toTick] */
import { runLevel, type RunnerLevel } from '../../sim-runner/levels';
import { preset, type ProgressionPreset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver, PathProbe } from '../threat/observer';
const level = process.argv[2] as RunnerLevel, tier = (process.argv[3] ?? 'low') as 'low' | 'high', id = Number(process.argv[4]);
const from = Number(process.argv[5] ?? 0), to = Number(process.argv[6] ?? 1e9);
const campaign = preset(`${level}-default` as ProgressionPreset); campaign.settings.quality = tier;
const probe = new PathProbe();
await runLevel(level, 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, beforeBegin: world => { new ThreatObserver(world, level); },
  stopWhen: w => w.tick > to,
  onTick: w => {
    if (w.tick < from || w.tick % 30) return;
    const e = w.entities.get(id), p = w.entities.get(1)!.transform;
    if (!e?.infected) return;
    const r = e.combat?.radius ?? .35, src = w.infected!.navigation.grid(e.transform), body = probe.bodyGrid(src, r);
    const cell = body.nearestCell(e.transform.x, e.transform.z, r), d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
    console.log(w.tick, e.transform.x.toFixed(2), e.transform.z.toFixed(2), e.infected.state, e.infected.l1?.mode ?? '-', 'hp', e.health.current, 'bodyCell', cell, 'navClear', src.clear(e.transform.x, e.transform.z, src.clearance), 'bodyClear', body.clear(e.transform.x, e.transform.z, r),
      'd', d.toFixed(1), 'bounded', d <= 30 ? probe.query(src, e, p, 2.5) : '-', 'courier', p.x.toFixed(1), p.z.toFixed(1), 'vault', !!e.infected.vault, 'stun', e.infected.recoverAt ?? -1,
      ...(e.infected.l1 ? ['origin', e.infected.l1.search.originX?.toFixed(1), e.infected.l1.search.originZ?.toFixed(1), 'probe', e.infected.l1.search.next, e.infected.l1.search.probes.slice(Math.max(0, e.infected.l1.search.next) * 2, Math.max(0, e.infected.l1.search.next) * 2 + 2).map(v => v.toFixed(1)).join(','), 'goal', e.infected.l1.hasGoal ? `${e.infected.l1.goalX.toFixed(1)},${e.infected.l1.goalZ.toFixed(1)}` : '-'] : []));
  },
});
process.exit(0);
