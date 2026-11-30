/* eslint-disable @typescript-eslint/no-explicit-any -- diagnostic */
/** G-13 L8: replicate the observer's follower pace sample (leader displacement, breach gate, walking filter) for the given ids. Usage: tier ids... */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const tier = process.argv[2] as 'low' | 'high', ids = process.argv.slice(3).map(Number);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
let prev: { x: number; z: number } | null = null;
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, { quality: tier, onTick: (w: any) => {
  const p = w.entities.get(1).transform; const leader = prev ? Math.hypot(p.x - prev.x, p.z - prev.z) * 60 : 0; prev = { x: p.x, z: p.z };
  if (w.tick % 30 || !w.missions.l8?.state.breachedAt || leader <= .2) return;
  const rows = ids.map(id => { const e = w.entities.get(id); if (!e) return `${id}:-`;
    const gap = Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
    return `${id}:${(e.motion?.speed ?? 0).toFixed(1)}@${gap.toFixed(0)}${e.civilian?.survivor?.arenaWait ? 'W' : ''}${e.civilian?.state ?? ''}`; });
  console.log(`t${w.tick} L${leader.toFixed(1)} (${p.x.toFixed(0)},${p.z.toFixed(0)}) ${rows.join(' ')}`);
} } as any);
process.exit(0);
