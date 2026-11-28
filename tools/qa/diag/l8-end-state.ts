/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8: dump L8 end-of-route state at given ticks on the accept complete policy. Usage: tier tick... */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const tier = process.argv[2] as 'low' | 'high', ticks = process.argv.slice(3).map(Number);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, stopWhen: (w: any) => w.tick > ticks.at(-1)!,
  onTick: (w: any) => {
    if (!ticks.includes(w.tick)) return;
    const m = w.missions, zoo = m.l8, s = zoo.state, p = w.entities.get(1).transform, car = w.vehicles.cars.get(s.carId).entity;
    console.log(JSON.stringify({ tick: w.tick, phase: m.state.phase, steps: Object.fromEntries(Object.entries(m.state.steps).map(([k, v]: any) => [k, v.status])), active: w.vehicles.active,
      p: [p.x.toFixed(1), p.z.toFixed(1)], departureAt: s.departureAt, driverAt: s.driverAt, sealedAt: s.sealedAt, recycled: s.strandedRecycled, boarding: zoo.boarding(),
      seats: (car.vehicle.passengers ?? []).map((q: any) => `${q.id}:${q.phase}`), passengers: zoo.passengers().map((id: number) => { const e = w.entities.get(id); return `${id}@${e?.transform.x.toFixed(0)},${e?.transform.z.toFixed(0)}${e?.passengerOf !== undefined ? 'A' : ''}${e?.health.current <= 0 ? 'D' : ''}`; }),
      near: w.infected.active.filter((e: any) => e.health.current > 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 25).map((e: any) => `${e.id}:${e.archetype}@${e.transform.x.toFixed(0)},${e.transform.z.toFixed(0)}:${e.infected.state}`) }));
  },
} as any).catch(() => undefined);
process.exit(0);
