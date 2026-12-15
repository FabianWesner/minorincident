/** Presentation-only reaction of a vehicle body to the infected it hits or drives over (PO 2026-12-15: "when driving
 * over Zombie, I want sounds and the car should make a bump"). Fed from the sim's `vehicle.infected-hit` event; nothing
 * here writes sim state, so fingerprints stay identical. Time is in sim ticks (tick + render alpha). */
import { infectedTraits } from '../../data/infected';
import type { SimWorld } from '../../sim/root/SimWorld';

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
}
interface Impulse {
  at: number;
  amp: number;
  /** +1 front axle lifts the nose, -1 rear axle drops it, -0.6 a frontal knock dips it. */
  nose: number;
}

/** One wheel pass lasts 12 ticks (0.2 s); summed passes are capped so a pack never turns into a seasick ride. */
export const bumpTuning = { passTicks: 12, lift: 0.075, pitch: 0.03, maxLift: 0.13, maxPitch: 0.05, rearShare: 0.7, keep: 12 };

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
    this.kicks.set(carId, { seq: ++this.seq, at: h.tick, strength: h.runOver ? strength : strength * 0.6 });
    let list = this.cars.get(carId);
    if (!list) this.cars.set(carId, (list = []));
    if (h.runOver) {
      // The leading axle lifts its end first; the trailing axle reaches the body one wheelbase later.
      const trail = Math.max(4, Math.min(30, Math.round((h.wheelbase / Math.max(1, Math.abs(h.speed))) * 60)));
      list.push({ at: h.tick, amp: strength, nose: lead }, { at: h.tick + trail, amp: strength * bumpTuning.rearShare, nose: -lead });
    } else list.push({ at: h.tick, amp: strength * 0.6, nose: -0.6 * lead });
    if (list.length > bumpTuning.keep) list.splice(0, list.length - bumpTuning.keep);
  }
  /** Once per frame: set the presentation time, drop finished passes, and follow the world's hit events from the first frame. */
  sync(world: SimWorld, time: number): void {
    this.now = time;
    for (const [id, list] of this.cars) {
      for (let i = list.length - 1; i >= 0; i--) if (time - list[i].at >= bumpTuning.passTicks) list.splice(i, 1);
      if (!list.length) this.cars.delete(id);
    }
    for (const [id, k] of this.kicks) if (time - k.at >= bumpTuning.passTicks) this.kicks.delete(id);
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
  /** The car's latest hit while its bump is still in flight (a stale hit never kicks a camera that comes back late). */
  kick(carId: number, time = this.now): BumpKick | undefined {
    const k = this.kicks.get(carId);
    return k && time - k.at < bumpTuning.passTicks ? k : undefined;
  }
  /** The summed pose at `time` (ticks); null when nothing is in flight. Pure: `sync` drops finished passes. */
  pose(carId: number, time = this.now): BumpPose | null {
    const list = this.cars.get(carId);
    if (!list?.length) return null;
    let lift = 0,
      pitch = 0;
    for (const impulse of list) {
      const u = (time - impulse.at) / bumpTuning.passTicks;
      if (u < 0 || u >= 1) continue;
      const shape = Math.sin(Math.PI * u);
      lift += bumpTuning.lift * impulse.amp * shape;
      pitch += bumpTuning.pitch * impulse.amp * impulse.nose * shape;
    }
    return {
      lift: Math.min(bumpTuning.maxLift, lift),
      pitch: Math.max(-bumpTuning.maxPitch, Math.min(bumpTuning.maxPitch, pitch)),
    };
  }
  dispose(): void {
    this.stop?.();
    this.stop = undefined;
    this.cars.clear();
    this.kicks.clear();
  }
}
