/** Threat-audit G-13 passive flags (SLOW_FOLLOWER 354/356): runs the passive L8 policy (complete route, passive courier, low) and prints
 * who the named followers are and their gap/speed against the group every PERIOD ticks after the breach.
 * Usage: IDS=354,356 node --import tsx/esm tools/qa/diag/l8-passive-lag.ts [seed] */
import { runLevel } from '../../sim-runner/levels';
const seed = Number(process.argv[2] ?? 1), ids = (process.env.IDS ?? '354,356').split(',').map(Number), period = Number(process.env.PERIOD ?? 300);
const tier = (process.env.TIER ?? 'low') as 'low' | 'high';
let described = false;
try { await runLevel('L8', 'complete', seed, Number(process.env.SECONDS ?? 600), 'auto', undefined, undefined, 0, { quality: tier, passive: true, onTick: w => {
  const s = w.missions?.l8?.state; if (!s?.breachedAt || w.tick % period) return;
  const p = w.entities.get(1)!, zoo = w.missions!.l8!;
  const speed = (e: { locomotion?: { vx: number; vz: number } }) => Math.hypot(e.locomotion?.vx ?? 0, e.locomotion?.vz ?? 0);
  const all = zoo.followers(), median = all.map(speed).sort((a, b) => a - b)[all.length >> 1] ?? 0;
  if (!described) { described = true; for (const id of ids) { const e = w.entities.get(id); console.log('who', id, e?.archetype, 'slot', e?.civilian?.survivor?.slot, 'ally', e?.civilian?.ally?.role ?? '-', 'gun', !!e?.civilian?.ally?.gun, 'engaged', e?.civilian?.ally?.engaged, 'injured', e?.civilian?.survivor?.injured); } }
  console.log(`t${w.tick} p@${p.transform.x.toFixed(0)},${p.transform.z.toFixed(0)} v=${speed(p as never).toFixed(1)} median v=${median.toFixed(2)} ` + ids.map(id => { const e = w.entities.get(id); if (!e) return `${id}:-`; const a = e.civilian?.ally; return `${id}: d=${Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z).toFixed(1)} v=${speed(e).toFixed(2)} tgt=${a?.targetId ?? '-'} strike=${a?.strikeAt ? 1 : 0} flinch=${(a?.flinchUntil ?? 0) > w.tick ? 1 : 0} story=${e.civilian?.story?.clip ?? '-'}`; }).join(' | '));
} }); } catch (error) { if (!String(error).includes('stopped')) throw error; }
process.exit(0);
