/** PO 2026-11-30 L8 probe: (a) do the soldiers (guards, Hale, Reyes) fire at infected beside them, (b) do all survivors follow after
 * each arena. Native complete bot, seed SEED (default 1), TIER. Prints per 5 s: each soldier's nearest live infected, engaged/target,
 * shots in the window; "idle-near" = a soldier with a live non-boss infected within 5 m in line of sight that fired 0 shots in 2 s.
 * After each cleared-<arena> checkpoint prints follower distances to the courier for 40 s.
 * Usage: TIER=high node --import tsx/esm tools/qa/diag/l8-guard-follow.ts [seed] */
import { runLevel } from '../../sim-runner/levels';
const seed = Number(process.argv[2] ?? 1), tier = (process.env.TIER ?? 'high') as 'low' | 'high', until = Number(process.env.UNTIL ?? 0);
const shots = new Map<number, number[]>(); let idleNear = 0, nearSamples = 0;
const clearedAt = new Map<string, number>();
let boardStart = 0, boardDone = 0, firstSeat = 0;
try { await runLevel('L8', 'complete', seed, 1500, 'auto', undefined, undefined, 0, { quality: tier, stopWhen: w => !!until && w.tick > until, beforeBegin: w => {
  w.events.on('ally.attack', e => { if (e.type === 'ally.attack') { const l = shots.get(e.sourceId) ?? []; l.push(e.tick); shots.set(e.sourceId, l); } });
  w.events.on('mission.signal', e => { if (e.type === 'mission.signal' && /l8\.arena\.\w+\.(cleared|engaged)/.test(e.name)) { console.log('signal', e.name, 't', e.tick); if (e.name.endsWith('cleared')) clearedAt.set(e.name, e.tick); } });
}, onTick: w => {
  const s = w.missions?.l8?.state; if (!s?.sealedAt) return;
  // Boarding time: from the first boarding tick (courier at the APC, all arenas clear) to the whole group aboard.
  const zoo = w.missions!.l8!;
  if (!boardStart && zoo.boarding()) { boardStart = w.tick; console.log('boarding starts t', w.tick, 'group', zoo.passengers().length); }
  const seated = w.vehicles!.cars.get(s.carId)?.entity.vehicle?.passengers?.filter(p => p.phase === 'seated').length ?? 0;
  if (boardStart && !firstSeat && seated) firstSeat = w.tick;
  if (boardStart && !boardDone && (w.tick - boardStart) % 120 === 0) { const out = zoo.passengers().map(id => w.entities.get(id)!).filter(e => e.passengerOf === undefined); const door = w.vehicles!.passengerDoor(s.carId); console.log(`board +${((w.tick - boardStart) / 60).toFixed(0)}s seated ${seated}/${zoo.passengers().length} driver=${w.vehicles!.active === s.carId} outside: ${out.map(e => `${e.id}:${Math.hypot(e.transform.x - door.x, e.transform.z - door.z).toFixed(1)}`).join(' ')}`); if (seated === zoo.passengers().length) { boardDone = w.tick; console.log(`BOARDED ${seated} in ${((w.tick - boardStart) / 60).toFixed(1)} s`); } }
  if (boardStart && !boardDone && w.missions!.state.states.aboard) { boardDone = w.tick; console.log(`BOARDED ${seated} seated in ${((w.tick - boardStart) / 60).toFixed(1)} s (first seat +${((firstSeat - boardStart) / 60).toFixed(1)} s)`); }
  const soldiers = [...s.guards, s.haleId, s.reyesId].map(id => w.entities.get(id)).filter(e => e && e.health.current > 0 && e.civilian?.ally && e.passengerOf === undefined);
  if (w.tick % 30 === 0) for (const g of soldiers) {
    const near = w.infected!.active.filter(o => o.health.current > 0 && !o.hidden && !o.infected?.hidden && !o.emerging && !o.infectionRise && !o.infected?.arenaBoss && Math.hypot(o.transform.x - g!.transform.x, o.transform.z - g!.transform.z) <= 5 && w.combat!.query.shotVisible(g!.transform, o.transform, o.id));
    if (!near.length) continue;
    nearSamples++;
    const fired = (shots.get(g!.id) ?? []).some(t => t > w.tick - 120);
    if (!fired) { idleNear++; if (idleNear % 10 === 1) { const a = g!.civilian!.ally!; console.log(`idle-near t${w.tick} soldier ${g!.id} @${g!.transform.x.toFixed(1)},${g!.transform.z.toFixed(1)} engaged=${a.engaged} target=${a.targetId} arenaWait=${!!a.arenaWait} hold=${a.hold} survivor=${!!g!.civilian!.survivor} infected ${near.map(o => `${o.id}:${o.infected!.state}@${Math.hypot(o.transform.x - g!.transform.x, o.transform.z - g!.transform.z).toFixed(1)}m t=${o.infected!.targetId}`).join(' ')}`); } }
  }

  for (const [name, at] of clearedAt) if ((w.tick - at) % 600 === 0 && w.tick - at <= 2400 && w.tick > at) {
    const p = w.entities.get(1)!;
    const f = w.missions!.l8!.followers().map(e => `${e.id}:${Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z).toFixed(0)}`);
    for (const e of w.missions!.l8!.followers()) { const d = Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z); if (d > 30) { const c = e.civilian!; console.log(`  far ${e.id} ${d.toFixed(0)}m @${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} state=${c.state} mode=${c.survivor?.mode} arenaWait=${!!c.survivor?.arenaWait} ally=${!!c.ally} allyWait=${!!c.ally?.arenaWait} path=${c.path.length} goal=${c.goal} hp=${e.health.current | 0} v=${Math.hypot(e.locomotion?.vx ?? 0, e.locomotion?.vz ?? 0).toFixed(2)}`); } }
    console.log(`followers +${(w.tick - at) / 60}s after ${name} courier@${p.transform.x.toFixed(0)},${p.transform.z.toFixed(0)} n=${f.length} roster=${s.roster.length} far>15: ${f.filter(x => Number(x.split(':')[1]) > 15).join(' ')}`);
  }
} }); } catch (error) { if (!String(error).includes('stopped')) throw error; }
console.log(`soldier samples with a live infected <=5 m in LOS: ${nearSamples}; no shot in 2 s: ${idleNear}`);
console.log('shots per soldier', JSON.stringify(Object.fromEntries([...shots].map(([k, v]) => [k, v.length]))));
process.exit(0);
