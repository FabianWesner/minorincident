/** v3 D1: native complete-bot L8 run; every courier damage source and death in the gorilla arena, plus a gorilla state trace. */
import { runLevel } from '../../sim-runner/levels';
const seed = Number(process.argv[2] ?? 1808), tier = (process.env.TIER ?? 'low') as 'low' | 'high';
const dmg = new Map<string, number>(), deaths: string[] = [];
let inArena = false;
const report = await runLevel('L8', 'complete', seed, Number(process.env.SECONDS ?? 1200), 'auto', undefined, undefined, 0, { quality: tier, beforeBegin: w => {
  w.events.on('combat.hit', e => {
    if (e.type !== 'combat.hit' || e.targetId !== 1 || e.amount <= 0) return;
    const s = w.entities.get(e.sourceId), key = `${inArena ? 'G' : '-'} ${s?.archetype ?? 'none'}#${e.sourceId} ${e.actionId}`;
    dmg.set(key, (dmg.get(key) ?? 0) + e.amount);
  });
  w.events.on('player.died', e => {
    const p = w.entities.get(1)!.transform, near: string[] = [];
    for (const i of w.infected!.active) if (i.health.current > 0 && Math.hypot(i.transform.x - p.x, i.transform.z - p.z) < 10) near.push(`${i.archetype}#${i.id}@${Math.hypot(i.transform.x - p.x, i.transform.z - p.z).toFixed(1)}:${i.infected?.state}`);
    deaths.push(`t${e.tick} (${(e.tick / 60).toFixed(0)}s) at ${p.x.toFixed(1)},${p.z.toFixed(1)} cp=${w.missions!.state.checkpoint} near10=${near.join(' ')}`);
  });
}, onTick: w => {
  const zoo = w.missions!.l8!, g = zoo.state.arenas.find(a => a.id === 'gorilla')!;
  inArena = g.phase > 0 && g.phase < 3;
  if (process.env.STRIP && w.tick % 120 === 0) {
    const p = w.entities.get(1)!.transform;
    for (const i of w.infected!.active) if (i.health.current > 0 && i.transform.x > 110.4 && i.transform.x < 116 && i.transform.z > 46 && i.transform.z < 66 && Math.hypot(i.transform.x - p.x, i.transform.z - p.z) < 30) console.log(`strip t${w.tick} #${i.id} ${i.transform.x.toFixed(1)},${i.transform.z.toFixed(1)} st=${i.infected?.state} | p ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
  }
  const probe = Number(process.env.PROBE_ID ?? 0);
  if (probe && w.tick % 60 === 0 && w.tick >= Number(process.env.PROBE_FROM ?? 0) && w.tick <= Number(process.env.PROBE_TO ?? 1e9)) {
    const e = w.entities.get(probe), p = w.entities.get(1)!.transform;
    console.log(`probe t${w.tick} #${probe} ${e?.archetype} ${e?.transform.x.toFixed(1)},${e?.transform.z.toFixed(1)} hp${(e?.health.current ?? 0) | 0} st=${e?.infected?.state} boss=${e?.infected?.arenaBoss?.arena ?? '-'} sp=${e?.infected?.specialAttack?.move ?? '-'} | p ${p.x.toFixed(1)},${p.z.toFixed(1)} elephant=${zoo.state.arenas.find(a => a.id === 'elephant')!.phase}`);
  }
  if (inArena && w.tick % 120 === 0 && process.env.TRACE) {
    const e = w.entities.get(g.ids[0])!, p = w.entities.get(1)!, B = e.infected?.arenaBoss;
    console.log(`t${w.tick} ph${g.phase} cyc${g.cycle} g ${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} hp${e.health.current | 0} st=${e.infected?.state} sp=${e.infected?.specialAttack?.move ?? '-'}/${e.infected?.specialAttack?.stage ?? ''} appr=${B?.approach ?? '-'} cov=${!!B?.cover} barr=${B?.barrage ?? 0} scav=${B?.scavengeId ?? '-'} ledge=${!!B?.ledgeThrow} roof=${!!B?.roof} | p ${p.transform.x.toFixed(1)},${p.transform.z.toFixed(1)} hp${p.health.current | 0} d=${Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z).toFixed(1)} inf=${[...w.infected!.active].filter(i => i.health.current > 0 && !i.infected?.arenaBoss && Math.hypot(i.transform.x - p.transform.x, i.transform.z - p.transform.z) < 12).length}`);
  }
} });
console.log('completed', report.completed, 'time', report.time, 'deaths', report.deaths, 'outcome', report.outcome, report.blocker?.detail ?? '');
console.log(deaths.join('\n'));
console.log([...dmg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${v.toFixed(0).padStart(5)} ${k}`).join('\n'));
process.exit(0);
