/** L9 evacuation-bay hold probe (l9-evac-redesign, 2026-11-30; PO: "I'm somehow stuck, I cannot move the car anymore ... not clear for how long").
 * Plays L9 with the native complete bot up to the evacuation start, then for WINDOW s (default 120) lets POLICY drive the courier:
 *  - complete: the native bot unchanged;
 *  - passive:  no input at all (stays in the APC / at the hatch);
 *  - gas:      holds W the whole time (a player trying to drive on);
 *  - onfoot:   E at the start (climb out), walks 6 m away from the hull for 8 s, then walks to the APC's REAR and holds E to get back
 *              in (PO: "I also cannot re-enter the car easily"), then holds W.
 * SETUP=wall parks the APC nose-on against the bridge-gate wall in the bay's south half before the hand-off (the PO's screenshot).
 * Prints, every 2 s: HUD objective, APC pose/speed, active vehicle, courier HP, live infected near the APC, bus state; then deaths,
 * time to `evacuation-complete`, APC distance driven after it.
 * Usage: POLICY=passive TIER=high node --import tsx/esm tools/qa/acceptance/levels/L9/l9-evac-hold.ts [seed] */
import { runLevel } from '../../../../sim-runner/levels';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { objectiveText } from '../../../../../src/presentation/objectiveText';
import { l9Of } from '../../../../../src/levels/L9/access';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot, InputFrame } from '../../../../../src/sim/world/types';
type Driving = NonNullable<ReturnType<typeof l9Of>>['driving'];
type DrivingState = Driving['state'];
const seed = Number(process.argv[2] ?? 1),
  tier = (process.env.TIER ?? 'low') as 'low' | 'high',
  policy = process.env.POLICY ?? 'complete';
const windowS = Number(process.env.WINDOW ?? 120);
let placed = false,
  enteredAt = 0;
let startAt = 0,
  doneAt = 0,
  deaths = 0,
  lastHp = 100,
  doneX = 0,
  maxX = 0;
const texts = new Set<string>();
/** Records evacuation-complete and the APC's travel after it; every 2 s prints the HUD objective and the bay state. */
function logStatus(w: SimWorld, d: Driving, s: DrivingState, p: EntitySnapshot): void {
  const car = w.systems.vehicles!.cars.get(l9Of(w.systems.missions!)!.state.carId)!,
    c = car.entity.transform;
  if (s.evacuationDone && !doneAt) {
    doneAt = w.tick;
    doneX = c.x;
    console.log('evacuation-complete', `+${((w.tick - startAt) / 60).toFixed(1)}s`);
  }
  if (doneAt) maxX = Math.max(maxX, c.x);
  let text = '';
  try {
    text = objectiveText(w.systems.missions!, '');
  } catch (e) {
    text = `? ${(e as Error).message}`;
  }
  texts.add(text.replace(/\d+/g, '#'));
  if ((w.tick - startAt) % 120 === 0) {
    const bus = w.systems.vehicles!.cars.get(s.busId),
      live = w.systems.infected!.active.filter(
        e => e.health.current > 0 && !e.hidden && Math.hypot(e.transform.x - c.x, e.transform.z - c.z) < 15,
      ).length;
    console.log(
      `+${((w.tick - startAt) / 60) | 0}s`,
      JSON.stringify(text),
      'apc',
      c.x.toFixed(1),
      c.z.toFixed(1),
      'v',
      car.physics.speed.toFixed(1),
      'active',
      w.systems.vehicles!.active,
      'hatch',
      d!.hatch,
      'hp',
      p.health.current | 0,
      'inf<15',
      live,
      'attached',
      car.entity.vehicle!.attached.length,
      'bus',
      bus
        ? `${bus.entity.transform.x.toFixed(0)},${bus.entity.transform.z.toFixed(0)} v${bus.physics.speed.toFixed(1)} hidden=${!!bus.entity.hidden} stopped=${s.busStoppedAt !== null} ramAt=${s.busRamAt ?? 0}`
        : '-',
      'evac',
      `${s.evacuated.length}/${s.roster.length}`,
    );
  }
}
/** Per survivor: health, infection, position, carrier and the nearest live infected. */
function traceRoster(w: SimWorld, s: DrivingState): void {
  for (const id of s.roster) {
    const e = w.entities.get(id);
    if (!e) continue;
    const near = w.systems
      .infected!.active.filter(i => i.health.current > 0 && !i.hidden)
      .map(i => ({
        id: i.id,
        a: i.archetype,
        d: Math.hypot(i.transform.x - e.transform.x, i.transform.z - e.transform.z),
        wave: s.waves.includes(i.id),
        bus: s.busPassengers.includes(i.id),
      }))
      .sort((a, b) => a.d - b.d)[0];
    console.log(
      '  ',
      `+${((w.tick - startAt) / 60) | 0}s`,
      e.civilian?.survivor?.key,
      'hp',
      e.health.current | 0,
      'inf',
      !!e.infected || !!e.infection,
      'at',
      e.transform.x.toFixed(1),
      e.transform.z.toFixed(1),
      'hidden',
      !!e.hidden,
      'pOf',
      e.passengerOf ?? '-',
      'state',
      e.civilian?.state,
      'nearest',
      near ? `${near.a} ${near.d.toFixed(1)} wave=${near.wave} bus=${near.bus}` : '-',
    );
  }
}
/** The on-foot policy: climb out, walk away for 8 s, return to the APC's rear and hold E, then drive on. */
function onFootInput(w: SimWorld, p: EntitySnapshot, f: InputFrame): void {
  const t = w.tick - startAt,
    car = w.systems.vehicles!.cars.get(l9Of(w.systems.missions!)!.state.carId)!,
    c = car.entity.transform;
  if (t === 2) f.interact = true;
  else if (w.systems.vehicles!.active === null) {
    const rear = {
      x: c.x - Math.cos(c.yaw) * (car.physics.def.length / 2 + 1.2),
      z: c.z + Math.sin(c.yaw) * (car.physics.def.length / 2 + 1.2),
    };
    const goal = t < 8 * 60 ? { x: c.x - 10, z: c.z - 6 } : rear,
      dx = goal.x - p.transform.x,
      dz = goal.z - p.transform.z,
      len = Math.hypot(dx, dz);
    if (len > 0.6) f.move = { x: dx / len, z: dz / len };
    if (t >= 8 * 60 && len < 1.5) f.interact = t % 2 === 0;
  } else if (t > 8 * 60) {
    if (!enteredAt) {
      enteredAt = w.tick;
      console.log('RE-ENTERED', `+${(t / 60).toFixed(1)}s`, 'hullGap', car.physics.hullDistance(p.transform.x, p.transform.z).toFixed(2));
    }
    f.drive = { throttle: 1, steer: 0 };
  }
}
try {
  await runLevel('L9', 'complete', seed, 1200, 'auto', undefined, undefined, 0, {
    quality: tier,
    stopWhen: w => startAt > 0 && w.tick - startAt > windowS * 60,
    beforeBegin: w => {
      const apply = w.applyInput.bind(w);
      w.applyInput = (frame, scheme) => {
        const d = l9Of(w.systems.missions!)?.driving,
          s = d?.state,
          p = w.entities.get(1)!;
        if (process.env.SETUP === 'wall' && s && s.evacuationAt === null && !placed) {
          const car = w.systems.vehicles!.cars.get(l9Of(w.systems.missions!)!.state.carId)!;
          if (car.entity.transform.x > 400 && w.systems.chunks?.resident(468, -20)) {
            placed = true;
            (d as unknown as { placeCar(c: unknown, x: number, z: number, yaw: number): void }).placeCar(car, 467.5, -20, 0);
            Object.assign(p.transform, { x: 467.5, z: -20 });
            w.physics.playerBody!.setTranslation(p.transform, true);
            w.previousPlayer = { ...p.transform };
          }
        }
        if (s && !startAt && s.evacuationAt !== null) {
          startAt = w.tick;
          console.log('evacuation start tick', w.tick);
        }
        if (startAt && p.health.current <= 0 && lastHp > 0) {
          deaths++;
          console.log('DEATH', `+${((w.tick - startAt) / 60).toFixed(1)}s`);
        }
        lastHp = p.health.current;
        if (startAt && s) logStatus(w, d!, s, p);
        if (process.env.TRACE && startAt && s && (w.tick - startAt) % 60 === 0 && !s.evacuationDone) traceRoster(w, s);
        if (!startAt || policy === 'complete') {
          apply(frame, scheme);
          return;
        }
        const f = emptyInput();
        if (policy === 'gas') f.drive = { throttle: 1, steer: 0 };
        if (policy === 'onfoot') onFootInput(w, p, f);
        apply(f, scheme);
      };
    },
  });
} catch (e) {
  if ((e as Error).name !== 'LevelRunStopped' && !String(e).includes('stopped by observer')) throw e;
}
console.log(
  JSON.stringify(
    {
      seed,
      tier,
      policy,
      setup: process.env.SETUP ?? 'bot',
      reenteredS: enteredAt ? +((enteredAt - startAt) / 60).toFixed(1) : null,
      deaths,
      evacuationS: doneAt ? +((doneAt - startAt) / 60).toFixed(1) : null,
      drivenAfterM: doneAt ? +(maxX - doneX).toFixed(1) : null,
      texts: [...texts],
    },
    null,
    1,
  ),
);
