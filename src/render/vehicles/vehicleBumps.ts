/** Presentation-only reaction of a vehicle body to the infected it hits or drives over (PO 2026-12-15: "when driving
 * over Zombie, I want sounds and the car should make a bump"). Fed from the sim's `vehicle.infected-hit` event; nothing
 * here writes sim state, so fingerprints stay identical. Time is in sim ticks (tick + render alpha). */
import { infectedTraits } from '../../data/infected';
import type { SimWorld } from '../../sim/root/SimWorld';
import { RideDetector, type RideJolt } from './vehicleRide';

export interface BumpPose {
  /** Metres the drawn body (and the cab eye) rises. */
  lift: number;
  /** Radians, nose up positive. */
  pitch: number;
}
export interface BumpHit {
  tick: number;
  /** Vehicle speed (m/s) at the hit. */
  speed: number;
  /** Vehicle mass (kg); heavier hulls jolt less. */
  mass: number;
  wheelbase: number;
  /** Infected archetype; bigger bodies bump harder. */
  archetype: string | undefined;
  /** Wheels over the body (front, then rear axle) vs a frontal knock. */
  runOver: boolean;
  /** Rolling backwards: the rear axle meets the body first and a knock lands on the tail. */
  reversing?: boolean;
}
/** The latest hit of one car, for one-shot camera kicks: `seq` changes with every hit. */
export interface BumpKick {
  seq: number;
  at: number;
  strength: number;
  /** What hit the hull: an infected (roll only, as before), a rammed prop, a landing or a kerb/ramp lip (these also shake). */
  source: 'infected' | 'prop' | 'landing' | 'kerb' | 'impact';
  /** Camera shake intensity for View.shake (0 for infected hits). */
  shake: number;
}
interface Impulse {
  at: number;
  amp: number;
  /** +1 front axle lifts the nose, -1 rear axle drops it, -0.6 a frontal knock dips it. */
  nose: number;
  /** A landing compresses the springs: the body sinks instead of lifting, over a longer pass. */
  sink?: boolean;
  ticks?: number;
}

/** One wheel pass lasts 12 ticks (0.2 s); summed passes are capped so a pack never turns into a seasick ride. */
export const bumpTuning = { passTicks: 12, lift: 0.075, pitch: 0.03, maxLift: 0.13, maxPitch: 0.05, rearShare: 0.7, keep: 12 };
/**
 * l9-impact-feel (PO 2026-12-17: "It has to shake ... when I knock things over ... it of course has to bang"): road jolts and prop
 * rams. Landing: the body sinks up to `landingSink` m over `landingTicks` and the camera shakes; kerbs/ramp lips are a short
 * nose kick; a rammed prop knocks the nose down like a frontal infected hit plus a shake. `rumble*`: a 20 Hz buzz of the drawn
 * body and the cab eye while the wheels run over strips or rough ground.
 */
export const rideFeel = {
  landingTicks: 20,
  landingSink: 0.16,
  landingShake: 0.55,
  kerbShake: 0.18,
  impactShake: 0.6,
  propShake: 0.4,
  propReach: 3,
  rumbleLift: 0.012,
  /** Per-frame View.shake while rumbling (steady state about 3 cm at full rumble). */
  rumbleShake: 0.012,
  rumblePitch: 0.004,
  /** Radians per tick of the buzz (about 20 Hz at 60 ticks/s) and of the slower body shudder. */
  rumbleRate: 2.1,
  shudderRate: 0.55,
} as const;

/** 0..1.6: speed (felt from walking pace, full by ~13 m/s) × body size × hull weight (an APC still feels it). */
export function bumpStrength(speed: number, mass: number, archetype: string | undefined): number {
  const pace = Math.max(0.3, Math.min(1, (Math.abs(speed) - 1) / 12));
  const impact = infectedTraits(archetype)?.hullImpact;
  const body = impact === 'elephant' ? 1.6 : impact === 'heavy' ? 1.4 : impact === 'burst' ? 1.25 : 1;
  const heft = Math.max(0.7, Math.min(1, Math.sqrt(1500 / Math.max(1, mass))));
  return Math.min(1.6, pace * body * heft);
}

export class VehicleBumps {
  private readonly cars = new Map<number, Impulse[]>();
  private stop?: () => void;
  /** Latest presentation time (tick + alpha), set by the vehicle view each frame for other readers (a level cab lens). */
  now = 0;
  private readonly kicks = new Map<number, BumpKick>();
  private seq = 0;
  hit(carId: number, h: BumpHit): void {
    const strength = bumpStrength(h.speed, h.mass, h.archetype),
      lead = h.reversing ? -1 : 1;
    this.kicks.set(carId, { seq: ++this.seq, at: h.tick, strength: h.runOver ? strength : strength * 0.6, source: 'infected', shake: 0 });
    let list = this.cars.get(carId);
    if (!list) this.cars.set(carId, (list = []));
    if (h.runOver) {
      // The leading axle lifts its end first; the trailing axle reaches the body one wheelbase later.
      const trail = Math.max(4, Math.min(30, Math.round((h.wheelbase / Math.max(1, Math.abs(h.speed))) * 60)));
      list.push({ at: h.tick, amp: strength, nose: lead }, { at: h.tick + trail, amp: strength * bumpTuning.rearShare, nose: -lead });
    } else list.push({ at: h.tick, amp: strength * 0.6, nose: -0.6 * lead });
    if (list.length > bumpTuning.keep) list.splice(0, list.length - bumpTuning.keep);
  }
  private push(carId: number, impulse: Impulse): void {
    let list = this.cars.get(carId);
    if (!list) this.cars.set(carId, (list = []));
    list.push(impulse);
    if (list.length > bumpTuning.keep) list.splice(0, list.length - bumpTuning.keep);
  }
  /** A road jolt of the ride detector: landing (sink + big shake) or kerb/ramp lip (nose kick + small shake). */
  ride(carId: number, jolt: RideJolt): void {
    const landing = jolt.kind === 'landing',
      kerb = jolt.kind === 'kerb';
    this.kicks.set(carId, {
      seq: ++this.seq,
      at: jolt.tick,
      strength: jolt.strength * (kerb ? 0.5 : 1),
      source: jolt.kind,
      shake: jolt.strength * (landing ? rideFeel.landingShake : kerb ? rideFeel.kerbShake : rideFeel.impactShake),
    });
    if (landing) this.push(carId, { at: jolt.tick, amp: jolt.strength, nose: -0.5, sink: true, ticks: rideFeel.landingTicks });
    else this.push(carId, { at: jolt.tick, amp: jolt.strength, nose: kerb ? 1 : -1 });
  }
  /** A light prop rammed by this car: the nose knocks down, the camera jolts. */
  prop(carId: number, tick: number, strength: number): void {
    const s = Math.max(0.4, Math.min(1.4, strength));
    this.kicks.set(carId, { seq: ++this.seq, at: tick, strength: s, source: 'prop', shake: s * rideFeel.propShake });
    this.push(carId, { at: tick, amp: s * 0.8, nose: -0.6 });
  }
  /** Rumble 0..1 of the car (strips, rough ground) from its last ride step. */
  rumble(carId: number): number {
    return this.rideDetector.rumble(carId);
  }
  private readonly rideDetector = new RideDetector();
  private stopProps?: () => void;
  /** Once per frame: set the presentation time, drop finished passes, and follow the world's hit events from the first frame. */
  sync(world: SimWorld, time: number, camera?: { shake(intensity: number): void }): void {
    this.now = time;
    for (const [id, list] of this.cars) {
      for (let i = list.length - 1; i >= 0; i--) if (time - list[i].at >= (list[i].ticks ?? bumpTuning.passTicks)) list.splice(i, 1);
      if (!list.length) this.cars.delete(id);
    }
    const vehicles = world.systems?.vehicles;
    if (vehicles)
      for (const [id, car] of vehicles.cars) {
        if (car.entity.hidden || car.physics.body.isKinematic()) continue;
        const jolt = this.rideDetector.step(world, id);
        if (jolt) this.ride(id, jolt);
      }
    // A rammed light prop (Obstacles.ram: impulse 20 + 2 x speed; a settling prop reports 8) belongs to the hull it touches.
    this.stopProps ??= world.events.on('prop.impact', event => {
      if (event.type !== 'prop.impact' || event.impulse < 20) return;
      let best: number | undefined,
        gap = Infinity;
      for (const [id, car] of world.systems.vehicles?.cars ?? []) {
        const d =
          Math.hypot(car.entity.transform.x - event.position.x, car.entity.transform.z - event.position.z) - car.physics.def.length / 2;
        if (d < gap) [gap, best] = [d, id];
      }
      if (best !== undefined && gap < rideFeel.propReach) this.prop(best, event.tick, (event.impulse - 10) / 30);
    });
    for (const [id, k] of this.kicks) if (time - k.at >= bumpTuning.passTicks) this.kicks.delete(id);
    if (camera) this.shakeCamera(world, camera);
    this.stop ??= world.events.on('vehicle.infected-hit', event => {
      if (event.type !== 'vehicle.infected-hit') return;
      const car = world.systems.vehicles?.cars.get(event.sourceId);
      if (!car) return;
      const { mass, wheelbase } = car.physics.def;
      const archetype = world.entities.get(event.targetId)?.archetype;
      const { speed, forwardSpeed } = car.physics;
      this.hit(event.sourceId, {
        tick: event.tick,
        speed,
        mass,
        wheelbase,
        archetype,
        runOver: event.runOver,
        reversing: forwardSpeed < -0.25,
      });
    });
  }
  private shakeSeq = 0;
  /** The driven car's prop rams, landings, kerbs and solid hits jolt the camera (cab or follow); strips and rough ground keep a light
   * continuous shake. Infected hits keep their own cab roll only. View.shake honours the camera-shake setting. */
  private shakeCamera(world: SimWorld, camera: { shake(intensity: number): void }): void {
    const id = world.systems.vehicles?.active;
    if (id == null) return;
    const kick = this.kick(id);
    if (kick && kick.seq !== this.shakeSeq) {
      this.shakeSeq = kick.seq;
      if (kick.shake > 0) camera.shake(kick.shake);
    }
    const rumble = this.rideDetector.rumble(id);
    if (rumble > 0) camera.shake(rumble * rideFeel.rumbleShake);
  }
  /** The car's latest hit while its bump is still in flight (a stale hit never kicks a camera that comes back late). */
  kick(carId: number, time = this.now): BumpKick | undefined {
    const k = this.kicks.get(carId);
    return k && time - k.at < bumpTuning.passTicks ? k : undefined;
  }
  /** The summed pose at `time` (ticks); null when nothing is in flight. Pure: `sync` drops finished passes. */
  pose(carId: number, time = this.now): BumpPose | null {
    const list = this.cars.get(carId),
      rumble = this.rideDetector.rumble(carId);
    if (!list?.length && !rumble) return null;
    let lift = 0,
      pitch = 0,
      sink = 0;
    for (const impulse of list ?? []) {
      const u = (time - impulse.at) / (impulse.ticks ?? bumpTuning.passTicks);
      if (u < 0 || u >= 1) continue;
      if (impulse.sink) {
        // Hard compression then a damped rebound: down fast, back up past rest, settle.
        const shape = Math.sin(Math.PI * 2 * u) * (1 - u) * (u < 0.5 ? 1 : 0.45);
        sink += rideFeel.landingSink * Math.min(1, impulse.amp) * shape;
        pitch += bumpTuning.pitch * impulse.amp * impulse.nose * Math.sin(Math.PI * u);
        continue;
      }
      const shape = Math.sin(Math.PI * u);
      lift += bumpTuning.lift * impulse.amp * shape;
      pitch += bumpTuning.pitch * impulse.amp * impulse.nose * shape;
    }
    const buzz = rumble ? Math.sin(time * rideFeel.rumbleRate) * 0.7 + Math.sin(time * rideFeel.shudderRate) * 0.3 : 0;
    return {
      lift: Math.min(bumpTuning.maxLift, lift) - sink + rumble * rideFeel.rumbleLift * buzz,
      pitch: Math.max(-bumpTuning.maxPitch, Math.min(bumpTuning.maxPitch, pitch)) + rumble * rideFeel.rumblePitch * Math.sin(time * 1.7),
    };
  }
  dispose(): void {
    this.stop?.();
    this.stop = undefined;
    this.stopProps?.();
    this.stopProps = undefined;
    this.rideDetector.clear();
    this.cars.clear();
    this.kicks.clear();
  }
}
