/* eslint-disable @typescript-eslint/no-explicit-any -- L7-05 lane diagnostic, not shipped */
/** L7-05: per-tick trace of one infected (default Alpha 323) on the accept complete route between two ticks.
 * Usage: node --import tsx/esm tools/qa/diag/l7-alpha-wedge.ts low 323 7380 7480 */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver } from '../threat/observer';
const tier = (process.argv[2] ?? 'low') as 'low' | 'high', id = Number(process.argv[3] ?? 323), from = Number(process.argv[4] ?? 7380), to = Number(process.argv[5] ?? 7480);
const campaign = preset('L7-default'); campaign.settings.quality = tier;
await runLevel('L7', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, beforeBegin: (world: any) => { new ThreatObserver(world, 'L7'); },
  stopWhen: (w: any) => w.tick > to,
  onTick: (w: any) => {
    if (w.tick < from) return;
    const e = w.entities.get(id), p = w.entities.get(1).transform; if (!e) return;
    const b = e.infected;
    console.log(w.tick, e.transform.x.toFixed(2), e.transform.z.toFixed(2), b.state, 'solidClear', w.solids.clear(e.transform, e.combat?.radius ?? .35, e.id, false, .02),
      'courier', p.x.toFixed(1), p.z.toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && v !== null && v !== false && !['path', 'l1'].includes(k) && (typeof v !== 'object' || ['special', 'impulse', 'vault', 'alpha', 'move'].some(s => k.toLowerCase().includes(s)))))));
  },
} as any).catch(() => undefined);
process.exit(0);
