/** v3 D5: native L9 complete run; APC durability losses by source and every stretch where the APC stands still (>= 4 s) with what touches it. */
import { runLevel } from '../../sim-runner/levels';
const seed = Number(process.argv[2] ?? 1), tier = (process.env.TIER ?? 'low') as 'low' | 'high';
const loss = new Map<string, number>(), stills: string[] = [];
let still = 0, last = { x: 0, z: 0 }, lastHp = -1;
const report = await runLevel('L9', 'complete', seed, 600, 'auto', undefined, undefined, 0, { quality: tier, ...(process.env.ROUTE ? { l9Route: process.env.ROUTE } : {}), onTick: w => {
  const car = [...w.vehicles!.cars.values()].find(c => c.entity.vehicle?.driver === 1) ?? w.vehicles!.cars.get(w.vehicles!.active ?? -1);
  if (!car) return;
  const t = car.entity.transform, hp = car.entity.health.current;
  if (lastHp >= 0 && hp < lastHp) {
    const near = [...w.infected!.active].filter(i => i.health.current > 0 && Math.hypot(i.transform.x - t.x, i.transform.z - t.z) < 4).map(i => i.archetype).join(',');
    const key = `${w.missions!.def.steps.find(s => w.missions!.state.steps[s.id].status === 'active')?.id} near=${near || '-'}`;
    loss.set(key, (loss.get(key) ?? 0) + lastHp - hp);
  }
  lastHp = hp;
  if (Math.hypot(t.x - last.x, t.z - last.z) < .02) still++;
  else { if (still >= 240) stills.push(`t${w.tick - still}..${w.tick} ${(still / 60).toFixed(1)}s at ${t.x.toFixed(1)},${t.z.toFixed(1)} hp${hp | 0} attached=${car.entity.vehicle!.attached.length}`); still = 0; }
  last = { x: t.x, z: t.z };
  if (process.env.TRACE && w.tick % 300 === 0) console.log(`t${w.tick} apc ${t.x.toFixed(1)},${t.z.toFixed(1)} v=${car.physics.speed.toFixed(1)} hp${hp | 0} stuck=${car.physics.stuck}`);
} });
console.log('completed', report.completed, 'time', report.time, 'deaths', report.deaths, report.outcome);
console.log(stills.join('\n'));
console.log([...loss.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v.toFixed(0).padStart(5)} ${k}`).join('\n'));
process.exit(0);
