/**
 * Presentation-only ride feel of a driven vehicle (PO 2026-12-17, L9: "when I drive over things like that, it of course has to have a
 * corresponding effect on a car. It has to shake and so on, of course, and there have to be matching sounds"). Reads the sim's wheel
 * contacts, suspension and hull velocity once per tick and reports what the body just went over: a landing after airtime, a sharp
 * suspension hit (kerb, ramp lip, debris, rail) and a continuous rumble (authored strips, rough ground). Writes nothing to the sim,
 * so fingerprints stay identical; the vehicle view (hull bob, camera) and the audio service each keep their own detector.
 */
import { presentationOf } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';

/** landing after airtime; kerb: a sharp suspension stroke; impact: the hull stopped dead against something solid (pole, lamp, wall). */
export type RideJoltKind = 'landing' | 'kerb' | 'impact';
export interface RideJolt {
  kind: RideJoltKind;
  /** 0.3..1.6: how hard the hull hit (landing: sink speed; kerb: suspension stroke in one tick). */
  strength: number;
  tick: number;
}

/**
 * Measured on the L9 APC (tools/qa/acceptance/levels/L9/rideProbe.ts, seed 1): flat road keeps the per-tick suspension stroke under
 * 0.01 m, a ramp foot at 60 km/h strokes 0.05-0.07 m, the culvert jump leaves all four wheels for ~45 ticks and lands at 6-8 m/s.
 */
export const rideTuning = {
  /** All wheels off this long counts as a jump (a single-tick wheel hop is a kerb, not a landing). */
  airTicks: 8,
  /** Sink speed (m/s) of a full-strength landing. */
  landingVy: 6,
  /** Per-tick suspension stroke (m) of a kerb hit, and of a full-strength one. */
  kerbStroke: 0.03,
  kerbFull: 0.07,
  /** Ticks between two kerb jolts of one car (a ramp face is one hit, not ten). */
  kerbGap: 12,
  /** Below this speed (m/s) nothing rumbles or jolts from the road. */
  minSpeed: 1.5,
  /** Smoothed suspension stroke (m/tick) that starts / saturates the rough-ground rumble. */
  roughFrom: 0.004,
  roughFull: 0.02,
  /** Speed lost in one tick (m/s) that reads as a hit on a solid, from at least `impactFrom` m/s; a prop ram only costs 10 %. */
  impactDrop: 2.5,
  impactFrom: 4,
  impactFull: 7,
} as const;

interface Track {
  tick: number;
  speed: number;
  x: number;
  z: number;
  air: number;
  sink: number;
  kerbAt: number;
  rough: number;
  rumble: number;
}

export class RideDetector {
  private readonly cars = new Map<number, Track>();
  /**
   * Advance one car to the world's tick. Returns the jolt of this tick (at most one), null when nothing hit. Calling it again
   * within the same tick returns null, so a render frame rate above 60 Hz does not double events.
   */
  step(world: SimWorld, carId: number): RideJolt | null {
    const car = world.systems.vehicles?.cars.get(carId);
    if (!car) {
      this.cars.delete(carId);
      return null;
    }
    let t = this.cars.get(carId);
    if (!t)
      this.cars.set(
        carId,
        (t = {
          tick: world.tick,
          speed: Math.abs(car.physics.speed),
          x: car.entity.transform.x,
          z: car.entity.transform.z,
          air: 0,
          sink: 0,
          kerbAt: -1e9,
          rough: 0,
          rumble: 0,
        }),
      );
    if (t.tick === world.tick) return null;
    const ticks = Math.max(1, Math.min(10, world.tick - t.tick));
    t.tick = world.tick;
    const body = car.physics,
      speed = Math.abs(body.speed),
      vy = body.body.linvel().y,
      grounded = body.wheels.some(w => w.contact);
    let stroke = 0;
    for (let i = 0; i < body.wheels.length; i++)
      if (body.wheels[i].contact && body.previousWheels[i].contact)
        stroke = Math.max(stroke, Math.abs(body.wheels[i].suspension - body.previousWheels[i].suspension));
    t.rough += (stroke - t.rough) * Math.min(1, 0.08 * ticks);
    const before = t.speed,
      { x, z } = car.entity.transform,
      // A placed / restored car (checkpoint, scripted move) jumps: never read that as a crash or a landing.
      placed = Math.hypot(x - t.x, z - t.z) > 1.5 * ticks;
    t.speed = speed;
    t.x = x;
    t.z = z;
    if (placed) {
      t.air = 0;
      t.sink = 0;
      return null;
    }
    const authored = presentationOf(world).vehicle?.rumble?.(car.entity) ?? 0,
      pace = Math.max(0, Math.min(1, (speed - rideTuning.minSpeed) / 8));
    const rough = Math.max(0, Math.min(1, (t.rough - rideTuning.roughFrom) / (rideTuning.roughFull - rideTuning.roughFrom)));
    t.rumble = grounded ? Math.min(1, Math.max(authored, rough * 0.6) * pace) : 0;
    if (!grounded) {
      t.air += ticks;
      t.sink = Math.max(t.sink, -vy);
      return null;
    }
    const air = t.air,
      sink = t.sink;
    t.air = 0;
    t.sink = 0;
    if (ticks <= 2 && before >= rideTuning.impactFrom && before - speed >= rideTuning.impactDrop)
      return { kind: 'impact', strength: Math.max(0.5, Math.min(1.6, (before - speed) / rideTuning.impactFull)), tick: world.tick };
    if (air >= rideTuning.airTicks && sink > 1)
      return { kind: 'landing', strength: Math.max(0.5, Math.min(1.6, sink / rideTuning.landingVy)), tick: world.tick };
    if (speed >= rideTuning.minSpeed && stroke >= rideTuning.kerbStroke && world.tick - t.kerbAt >= rideTuning.kerbGap) {
      t.kerbAt = world.tick;
      return { kind: 'kerb', strength: Math.max(0.3, Math.min(1.2, stroke / rideTuning.kerbFull)), tick: world.tick };
    }
    return null;
  }
  /** 0..1 continuous rumble of the car's last step (strips, rough ground), already scaled by speed. */
  rumble(carId: number): number {
    return this.cars.get(carId)?.rumble ?? 0;
  }
  /** Ticks the car has had no wheel on the ground. */
  airborne(carId: number): number {
    return this.cars.get(carId)?.air ?? 0;
  }
  forget(carId: number): void {
    this.cars.delete(carId);
  }
  clear(): void {
    this.cars.clear();
  }
}
