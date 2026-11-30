/** D3 (l4-hold-fair): native census of dropped hand props (`droppedProp` entities) over the L4 war, every 20 s.
 * Usage: TIER=high node --import tsx/esm tools/qa/diag/l4-drop-census.ts [seed] */
import { runLevel } from '../../sim-runner/levels';
const seed = Number(process.argv[2] ?? 1), tier = (process.env.TIER ?? 'high') as 'low' | 'high';
let last = 0;
try { await runLevel('L4', 'complete', seed, 900, 'auto', undefined, undefined, 0, { quality: tier, stopWhen: w => w.tick > 14000, onTick: w => {
  if (w.tick - last < 1200) return; last = w.tick;
  const drops = [...w.entities.iterate()].filter(e => e.droppedProp), by: Record<string, number> = {}; const kinds: Record<string, number> = {}; for (const e of w.entities.iterate()) if (e.pickup || e.kind === 'projectile' || /weapon|wpn/.test(e.archetype ?? '')) kinds[`${e.kind}:${e.archetype}`] = (kinds[`${e.kind}:${e.archetype}`] ?? 0) + 1;
  for (const e of drops) by[e.droppedProp!] = (by[e.droppedProp!] ?? 0) + 1;
  const p = w.entities.get(1)!.transform, near = drops.filter(e => Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 15).length;
  console.log('t', w.tick, w.missions!.state.l4?.phase, 'drops', drops.length, JSON.stringify(by), 'within15', near, JSON.stringify(kinds));
} }); } catch (error) { if (!String(error).includes('stopped')) throw error; }
process.exit(0);
