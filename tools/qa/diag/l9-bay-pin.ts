/** L9 approach pin probe (l9-evac-redesign, 2026-11-30). The real-input HIGH segment from `mid-crossing` stood 2+ min at (446, -71),
 * just south of the evacuation bay, nose on the parked police van with the stall horde (incl. two 450-HP heavies) around the hull.
 * This runs L9 natively (complete bot) to the rail-stall restart, sets the APC on that pose, admits a pile like the browser one, and
 * then holds W steering toward the evacuation ring (as the real-input driver does). Prints the hull every second and any
 * `vehicle.recovering` events; reports how long the hull stayed within 5 m.
 * POLICY=reverse holds S+D instead (the real-input driver's stuck route-recovery loop: reversing into the van for 2 min).
 * Usage: TIER=high node --import tsx/esm tools/qa/diag/l9-bay-pin.ts [seed] */
import { runLevel } from '../../sim-runner/levels';
import { emptyInput } from '../../../src/input/InputFrame';
import { objectiveText } from '../../../src/sim/missions/objectiveText';
const seed = Number(process.argv[2] ?? 1), tier = (process.env.TIER ?? 'high') as 'low' | 'high', windowS = Number(process.env.WINDOW ?? 60);
let at = 0, recoveries = 0, stuckTicks = 0, anchor: { x: number; z: number } | null = null, startPose = { x: 0, z: 0 };
try { await runLevel('L9', 'complete', seed, 900, 'auto', undefined, undefined, 0, { quality: tier, stopWhen: w => at > 0 && w.tick - at > windowS * 60, beforeBegin: w => {
  const apply = w.applyInput.bind(w);
  w.events.on('vehicle.recovering', () => { if (at) { recoveries++; console.log('RECOVERING', `+${((w.tick - at) / 60).toFixed(1)}s`); } });
  w.applyInput = (frame, scheme) => {
    const l9 = w.missions!.l9, s = l9?.driving.state;
    if (!l9 || !s) { apply(frame, scheme); return; }
    const car = w.vehicles!.cars.get(l9.state.carId)!, c = car.entity.transform;
    if (!at && s.restarted && w.chunks?.resident(446, -71)) {
      at = w.tick;
      (l9.driving as unknown as { placeCar(c: unknown, x: number, z: number, yaw: number): void }).placeCar(car, Number(process.env.X ?? 446.5), Number(process.env.Z ?? -71.5), Number(process.env.YAW ?? .74));
      const p = w.entities.get(1)!; Object.assign(p.transform, { x: 446.5, z: -71.5 }); w.physics.playerBody!.setTranslation(p.transform, true);
      const pile = ['infected.brute', 'infected.brute', 'infected.armored', 'infected.runner', 'infected.runner', 'infected.sprinter', 'infected.runner', 'infected.dog', 'infected.runner', 'infected.screamer'];
      pile.forEach((type, i) => { const a = i / pile.length * Math.PI * 2; w.infected!.spawn(type, { x: 446.5 + Math.cos(a) * 5, z: -71.5 + Math.sin(a) * 5 }, { state: 'chase' }); });
      startPose = { x: 446.5, z: -71.5 }; anchor = { ...startPose };
      console.log('start tick', w.tick, 'apc', c.x.toFixed(1), c.z.toFixed(1));
    }
    if (!at) { apply(frame, scheme); return; }
    const t = w.tick - at, f = emptyInput();
    const want = -Math.atan2(0 - c.z, 457 - c.x), delta = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
    f.drive = process.env.POLICY === 'reverse' ? { throttle: -1, steer: -1 } : { throttle: 1, steer: Math.abs(delta) > .08 ? Math.sign(delta) : 0 };
    if (anchor && Math.hypot(c.x - anchor.x, c.z - anchor.z) < 5) stuckTicks++; else anchor = { x: c.x, z: c.z };
    if (t % 60 === 0) console.log(`+${t / 60}s`, 'apc', c.x.toFixed(1), c.z.toFixed(1), 'v', car.physics.speed.toFixed(1), 'attached', car.entity.vehicle!.attached.length, 'evac', s.evacuationAt !== null, JSON.stringify(objectiveText(w.missions!, '')));
    apply(f, scheme);
  };
} }); } catch (e) { if (!String(e).includes('stopped by observer')) throw e; }
console.log(JSON.stringify({ seed, tier, recoveries, longestWithin5mS: +(stuckTicks / 60).toFixed(1), from: startPose }));
