/** Lane diagnostic (L5-05 / L7-05): every 30 ticks while `step` is active, the infected within 30 m of the courier without a
 * body-clear path ≤ 2.5× direct (simplified census: no authored legs), with the path ratio. Prints only sub-100 % samples.
 * Usage: node --import tsx/esm tools/qa/diag/reach-log.ts L5 low look   (POLICY=stationary for the passive route) */
import { runLevel, type RunnerLevel } from '../../sim-runner/levels';
import { preset, type ProgressionPreset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver, PathProbe } from '../threat/observer';
const level = process.argv[2] as RunnerLevel, tier = (process.argv[3] ?? 'low') as 'low' | 'high', step = process.argv[4] ?? 'look';
const policy = (process.env.POLICY ?? 'complete') as 'complete' | 'stationary';
const campaign = preset(`${level}-default` as ProgressionPreset); campaign.settings.quality = tier;
const probe = new PathProbe();
let samples = 0, bad = 0;
await runLevel(level, 'complete', 1, policy === 'stationary' ? 240 : undefined, 'auto', campaign, undefined, 0, {
  quality: tier, passive: policy === 'stationary', beforeBegin: world => { new ThreatObserver(world, level); },
  onTick: w => {
    if (w.tick % 30 || w.missions!.state.steps[step]?.status !== 'active') return;
    const p = w.entities.get(1)!.transform, nav = w.infected!.navigation, blocked: string[] = [];
    let nearby = 0;
    for (const e of w.infected!.active) {
      if (e.health.current <= 0 || e.corpse || e.pendingAdmission) continue;
      const d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z); if (d > 30) continue;
      nearby++;
      const src = nav.grid(e.transform);
      if (probe.query(src, e, p, 2.5)) continue;
      const len = probe.distance(src, e, p);
      blocked.push(`${e.id}:${e.archetype.replace('infected.', '')}@${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} ${e.infected!.state} d${d.toFixed(1)} x${Number.isFinite(len) ? (len / d).toFixed(2) : 'none'}`);
    }
    if (!nearby) return;
    samples++;
    if (blocked.length) { bad++; console.log(w.tick, `courier ${p.x.toFixed(1)},${p.z.toFixed(1)}`, `${((nearby - blocked.length) / nearby * 100).toFixed(1)}% of ${nearby}`, blocked.join(' | ')); }
  },
});
console.log(`samples ${samples}, sub-100 ${bad}`);
process.exit(0);
