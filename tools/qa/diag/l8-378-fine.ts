/* eslint-disable @typescript-eslint/no-explicit-any -- diagnostic */
/** G-13 L8: fine trace of follower id between ticks (pos, speed, nearest body, static contact). Usage: tier id from to every */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const [tierArg, idArg, fromArg, toArg, everyArg] = process.argv.slice(2), tier = tierArg as 'low' | 'high', id = Number(idArg), from = Number(fromArg), to = Number(toArg), every = Number(everyArg);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, { quality: tier, stopWhen: (w: any) => w.tick > to, onTick: (w: any) => {
  if (w.tick < from || w.tick % every) return;
  const e = w.entities.get(id), p = w.entities.get(1).transform; if (!e) return;
  let near = '', best = 99;
  for (const o of w.entities.values()) { if (o === e || !o.transform || o.hidden) continue; const d = Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z); if (d < best) { best = d; near = `${o.id}${o.kind ?? ''}`; } }
  const s = e.civilian?.survivor;
  console.log(`t${w.tick} P(${p.x.toFixed(1)},${p.z.toFixed(1)}) ${id}(${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)}) sp${(e.motion?.speed ?? 0).toFixed(1)} near ${near}@${best.toFixed(2)} slot${s?.slot} ${JSON.stringify(e.civilian?.path ? { n: e.civilian.path.length } : null)}`);
} } as any).catch(() => undefined);
process.exit(0);
