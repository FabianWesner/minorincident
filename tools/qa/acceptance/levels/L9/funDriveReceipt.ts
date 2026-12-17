/**
 * l9-fun-drive native receipt (PO 2026-12-16): one L9 complete-bot run (`npx tsx tools/qa/acceptance/levels/L9/funDriveReceipt.ts [seed]`) that
 * reports completion and time, every APC stop > 1.5 s while driving (L9-19: none > 3 s), props smashed (L9-21), roof gatling rounds
 * and kills (L9-20), ramp passes and the largest pairwise vehicle-footprint overlap (APC, bus, trucks, wrecks; L9-22: none > 0.2 m).
 * Exits non-zero when a row fails.
 */
import '../../../../../src/levels/install';
import { runLevel } from '../../../../sim-runner/levels';
import { l9Course as await_cfg } from '../../../../../src/levels/L9/data';
import { l9Of } from '../../../../../src/levels/L9/access';
import { dCos, dSin, dHypot } from '../../../../../src/core/deterministicMath';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { trainTuning } from '../../../../../src/levels/L9/driving/trainLoop';

/** l9-train: a stop just west of a rail leg is the driver waiting for the burning train (a choice, not a forced stop). */
const trainWaitStop = (x: number) => [trainTuning.x0, trainTuning.x1].some(leg => x > leg - 45 && x < leg);
let trainHits: unknown[] = [];

type Box = { id: string; x: number; z: number; yaw: number; hl: number; hw: number };
function pen(a: Box, b: Box): number {
  // SAT penetration depth between two oriented rectangles (yaw: heading (cos, -sin)).
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].map(t => [dCos(t), -dSin(t)]);
  let min = Infinity;
  for (const [ax, az] of axes) {
    const proj = (r: Box) => {
      const c = r.x * ax + r.z * az,
        ux = dCos(r.yaw), uz = -dSin(r.yaw);
      const e = r.hl * Math.abs(ux * ax + uz * az) + r.hw * Math.abs(-uz * ax + ux * az);
      return [c - e, c + e];
    };
    const [a0, a1] = proj(a), [b0, b1] = proj(b);
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return 0;
    min = Math.min(min, o);
  }
  return min;
}
const seed = Number(process.argv[2] ?? 1);
let stopStart: number | null = null;
const stops: { ticks: number; x: number; z: number; tick: number; holding: boolean }[] = [];
const overlaps: Record<string, { max: number; tick: number }> = {};
const rammed = new Set<number>();
const rampSeen: Record<string, { dz: number; y: number; v: number }> = {};
let gun: unknown = null, airtime: unknown = null, evac: unknown = null;
let hooked = false;
const report = await runLevel('L9', 'complete', seed, undefined, 'auto', undefined, undefined, 0, {
  onTick(w: SimWorld) {
    const l9 = l9Of(w.systems.missions);
    if (!l9) return;
    if (!hooked) {
      hooked = true;
      w.events.on('prop.impact', e => {
        if (e.type === 'prop.impact' && e.impulse >= 20) rammed.add(e.sourceId);
      });
    }
    gun = w.systems.vehicleGun?.snapshot();
    airtime = l9.driving.state.airtime;
    evac = { evacuated: l9.driving.state.evacuated.length, route: l9.driving.state.route };
    trainHits = l9.driving.state.trainHits ?? [];
    const car = w.systems.vehicles?.cars.get(l9.state.carId);
    if (!car) return;
    for (const r of (await_cfg as typeof import('../../../../../src/levels/L9/data').l9Course).ramps) {
      const p = car.entity.transform;
      if (p.x > r.x - 8 && p.x < r.x + 14) {
        const e = (rampSeen[r.id] ??= { dz: 99, y: 0, v: 0 });
        e.dz = Math.min(e.dz, Math.round(Math.abs(p.z - r.z) * 10) / 10);
        e.y = Math.max(e.y, Math.round(p.y * 100) / 100);
        e.v = Math.max(e.v, Math.round(car.physics.speed * 10) / 10);
      }
    }
    const driving = l9.state.phase === 'driving' && w.systems.vehicles!.active === car.entity.id;
    if (driving && car.physics.speed < 0.5) {
      stopStart ??= w.tick;
    } else if (stopStart !== null) {
      const t = w.tick - stopStart;
      if (t > 90) stops.push({ ticks: t, x: Math.round(car.entity.transform.x), z: Math.round(car.entity.transform.z), tick: stopStart, holding: l9.driving.holding(car.entity.id) });
      stopStart = null;
    }
    // vehicle footprints
    const boxes: Box[] = [];
    for (const c of w.systems.vehicles!.cars.values()) {
      if (c.entity.hidden || c.entity.vehicle?.scripted) continue;
      boxes.push({ id: `car:${c.entity.id}:${c.entity.archetype}`, x: c.entity.transform.x, z: c.entity.transform.z, yaw: c.entity.transform.yaw, hl: c.physics.def.length / 2, hw: c.physics.def.width / 2 });
    }
    for (const id of l9.driving.state.trucks) {
      const t = w.entities.get(id);
      if (t && !t.hidden) boxes.push({ id: `truck:${id}`, x: t.transform.x, z: t.transform.z, yaw: t.transform.yaw, hl: 3.46, hw: 1.43 });
    }
    for (const [id, bs] of w.systems.vehicles!.wrecks) bs.forEach((b, i) => boxes.push({ id: `wreck:${id}:${i}`, x: b.x, z: b.z, yaw: 0, hl: b.halfX, hw: b.halfZ }));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        if (boxes[i].id.startsWith('wreck') && boxes[j].id.startsWith('wreck')) continue;
        if (dHypot(boxes[i].x - boxes[j].x, boxes[i].z - boxes[j].z) > 12) continue;
        const p = pen(boxes[i], boxes[j]);
        if (p > 0.2) {
          const key = `${boxes[i].id}|${boxes[j].id}`;
          if (!overlaps[key] || overlaps[key].max < p) overlaps[key] = { max: Math.round(p * 100) / 100, tick: w.tick };
        }
      }
  },
  onComplete: undefined,
} as never);
console.log(JSON.stringify({ seed, completed: report.completed, time: report.time, deaths: report.deaths, outcome: report.outcome, furthest: report.furthestObjective }));
const trainWaits = stops.filter(s => trainWaitStop(s.x));
console.log(JSON.stringify({ trainHits, trainWaits }));
console.log(JSON.stringify({ stopsOver1_5s: stops.sort((a, b) => b.ticks - a.ticks).slice(0, 8), propsSmashed: rammed.size, rampSeen, gun, airtime, evac, overlaps }));
const longest = Math.max(0, ...stops.filter(s => !trainWaitStop(s.x)).map(s => s.ticks)),
  kills = (gun as { kills?: number } | null)?.kills ?? 0,
  failed = [
    !report.completed && 'not completed',
    longest > 180 && `stop ${longest} ticks > 3 s`,
    rammed.size < 10 && `props smashed ${rammed.size} < 10`,
    kills < 1 && 'no gatling kill',
    Object.keys(overlaps).length > 0 && 'vehicle footprints overlap > 0.2 m',
    trainHits.some(h => (h as { target: string }).target === 'apc') && 'the careful driver was hit by the train',
  ].filter(Boolean);
console.log(failed.length ? `FAIL ${failed.join('; ')}` : 'PASS');
process.exit(failed.length ? 1 : 0);
