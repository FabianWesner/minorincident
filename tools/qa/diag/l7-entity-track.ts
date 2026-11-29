/* eslint-disable @typescript-eslint/no-explicit-any -- L7-05 lane diagnostic, not shipped */
/** L7-05: print one entity's pose every N ticks on the accept complete route.
 * Usage: node --import tsx/esm tools/qa/diag/l7-entity-track.ts low 1235332690 7000 7700 30 */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver } from '../threat/observer';
const tier = (process.argv[2] ?? 'low') as 'low' | 'high', id = Number(process.argv[3]), from = Number(process.argv[4]), to = Number(process.argv[5]), every = Number(process.argv[6] ?? 30);
const campaign = preset('L7-default'); campaign.settings.quality = tier;
await runLevel('L7', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, beforeBegin: (world: any) => { new ThreatObserver(world, 'L7'); },
  stopWhen: (w: any) => w.tick > to,
  onTick: (w: any) => {
    if (w.tick < from || (w.tick - from) % every) return;
    const e = w.entities.get(id), p = w.entities.get(1).transform;
    console.log(w.tick, e ? `${e.transform.x.toFixed(2)},${e.transform.z.toFixed(2)},y${e.transform.y.toFixed(2)} yaw${e.transform.yaw.toFixed(2)} hidden${!!e.hidden}` : 'absent', 'courier', p.x.toFixed(1), p.z.toFixed(1),
      'inBlocker', w.solids.staticContacts({ x: -29.5, y: .83, z: 43.5, yaw: 0 }, .2, 0).map((c: any) => c.id).join('|'));
  },
} as any).catch(() => undefined);
process.exit(0);
