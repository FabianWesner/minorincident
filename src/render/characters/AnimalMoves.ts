import type { Matrix4 } from 'three';
import type { EntitySnapshot } from '../../sim/world/types';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';

/**
 * The animal signature moves as presentation only (never read by the sim). Each species gets its
 * own body language for its telegraph and its strike, layered on the baked animal atlas by CrowdLocomotion:
 * - lion / lioness: low stalk with a shoulder roll, crouch + butt wiggle before the pounce, a leap with forelegs
 *   reaching and hind legs stretched, a rear-up pin with a biting jaw, a head-up roar;
 * - flamingo: real flight (cruise height with wing beats), a climb on the telegraph and a swoop down the dive lane
 *   and back up; dead birds fall;
 * - gorilla: chest-beat (existing layer), both arms high before the pound and a full-body slam;
 * - elephant: trunk up (trumpet) and a front-leg stamp before the charge, head down while charging;
 * - monkey: a leap arc for the grab and a visible cling on the courier with a shaking body.
 * Angles in radians in the hip parent's space (+x forward, +y up, +z lateral); +pitch = nose up, +front/+hind = leg
 * swung forward.
 */
export interface AnimalPose {
  /** Pelvis drop (m); planted paws bend the legs. */
  crouch: number;
  pitch: number;
  roll: number;
  head: number;
  jaw: number;
  front: number;
  hind: number;
  /** Gorilla: both arms raised over the head (0..1). */
  armsUp: number;
  /** Elephant: left foreleg lifted for a stamp (0..1). */
  stamp: number;
  /** Elephant trunk raised (rad). */
  trunk: number;
  /** Flamingo: wings spread (0..1) and beat angle (rad). */
  wing: number;
  flap: number;
  /** Paws leave the ground: skip paw planting and sole grounding for this frame. */
  airborne: boolean;
}
const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
const clamp01 = (u: number): number => Math.max(0, Math.min(1, u));
export type AnimalSpecies = 'dog' | 'lion' | 'flamingo' | 'gorilla' | 'elephant' | 'monkey' | 'zebra';
export function animalSpecies(e: EntitySnapshot): AnimalSpecies | undefined {
  const id = e.civilian?.enclosureAnimal ?? e.archetype?.replace(/^infected\./, '');
  return id === 'dog' || id === 'lion' || id === 'lioness'
    ? id === 'lioness'
      ? 'lion'
      : id
    : id === 'flamingo' || id === 'gorilla' || id === 'elephant' || id === 'monkey' || id === 'zebra'
      ? id
      : undefined;
}
/** Flamingo cruise height over the ground while the flock is engaged (m). */
export const flamingoCruise = 2.4;

/** One frame's inputs for the species poses (one reused object). */
interface MoveInput {
  e: EntitySnapshot;
  renderTick: number;
  speed: number;
  gaitPhase: number;
  b: EntitySnapshot['infected'];
  a: NonNullable<EntitySnapshot['infected']>['specialAttack'] | undefined;
  dead: boolean;
  t: number;
  windup: number;
  travel: number;
  grabbing: boolean;
  stalkWeight?: number;
  landingIndex?: number;
}
/** Eased flight pose, kept from take-off to landing. */
interface FlightState {
  y: number;
  tick: number;
  pitch: number;
  /** Tick the soles came back to the ground. */
  touch?: number;
  /** Value and speed of each sprung channel. */
  springs: Record<'hind' | 'pitch' | 'wing' | 'head', [number, number]>;
}
const flightState = (tick: number): FlightState => ({
  y: 0,
  tick,
  pitch: 0,
  springs: { hind: [0, 0], pitch: [0, 0], wing: [0, 0], head: [0, 0] },
});
export class AnimalMoves {
  private readonly input = {} as MoveInput;
  private herdLandings: readonly { x: number; z: number }[] = [];
  constructor(private readonly epochs: EpochClock = fixedEpoch) {}
  /** Authored landing points by arena slot; an empty list leaves flying actors at their simulated destination. */
  setHerdLandings(points: readonly { x: number; z: number }[]): void { this.herdLandings = points; }
  private readonly pose: AnimalPose = {
    crouch: 0,
    pitch: 0,
    roll: 0,
    head: 0,
    jaw: 0,
    front: 0,
    hind: 0,
    armsUp: 0,
    stamp: 0,
    trunk: 0,
    wing: 0,
    flap: 0,
    airborne: false,
  };
  /** Smoothed render height per flying/leaping animal (m above its sim position). */
  private readonly heights = new EntityCache<FlightState>(() => this.epochs());
  private readonly monkeyRelease = new EntityCache<{ tick: number; x: number; y: number; z: number }>(() => this.epochs());
  private readonly dogStrikes = new EntityCache<number>(() => this.epochs());
  /** Embedded dog bite phase, including render-only recovery; -1 outside an attack. */
  dogPhase = -1;
  /** Render-only height above the sim transform for this frame (flight, monkey leap/cling). */
  lift = 0;
  /** Phase override for the flight loop (0..1), or -1. */
  flightPhase = -1;

  /** Pose for one animal, or undefined when nothing species-specific applies this frame. */
  sample(e: EntitySnapshot, renderTick: number, speed: number, gaitPhase: number, traits?: { stalkWeight?: number; landingIndex?: number }): AnimalPose | undefined {
    this.lift = 0;
    this.flightPhase = -1;
    this.dogPhase = -1;
    const species = animalSpecies(e);
    if (!species || species === 'zebra') return undefined;
    const p = this.pose;
    p.crouch = p.pitch = p.roll = p.head = p.jaw = p.front = p.hind = p.armsUp = p.stamp = p.trunk = p.wing = p.flap = 0;
    p.airborne = false;
    const b = e.infected,
      a = b?.specialAttack,
      dead = !b ? e.health.current <= 0 : b.state === 'dead' || e.health.current <= 0;
    const t = renderTick / 60 + e.id * 0.37;
    const windup = a ? ease((renderTick - a.startTick) / Math.max(1, a.activeTick - a.startTick)) : 0;
    const travel = a?.destination
      ? clamp01(
          Math.hypot(e.transform.x - a.area.x, e.transform.z - a.area.z) /
            Math.max(0.5, Math.hypot(a.destination.x - a.area.x, a.destination.z - a.area.z)),
        )
      : 0;
    const grabbing = !!b && b.grabUntil > renderTick && !dead;
    const m = this.input;
    Object.assign(m, { e, renderTick, speed, gaitPhase, b, a, dead, t, windup, travel, grabbing, stalkWeight: traits?.stalkWeight, landingIndex: traits?.landingIndex });
    if (species === 'dog') return this.dogPose(m);
    if (species === 'lion') return this.lionPose(m);
    if (species === 'flamingo') return this.flamingoPose(m);
    if (species === 'gorilla') return this.gorillaPose(m);
    if (species === 'elephant') return this.elephantPose(m);
    return this.monkeyPose(m);
  }
  private dogPose(m: MoveInput): AnimalPose | undefined {
    const { e, renderTick, speed, gaitPhase, b, dead } = m,
      p = this.pose;
    if (!b || dead) {
      this.dogStrikes.delete(e.id);
      return undefined;
    }
    if (b.state === 'attack') this.dogStrikes.set(e.id, b.until);
    const strikeAt = this.dogStrikes.get(e.id);
    let phase: number | undefined;
    if (b.state === 'attack' && strikeAt !== undefined) phase = 0.5 * clamp01(1 - (strikeAt - renderTick) / 39);
    else if (strikeAt !== undefined && renderTick >= strikeAt - 1 && renderTick - strikeAt < 27)
      phase = 0.5 + (0.5 * Math.max(0, renderTick - strikeAt)) / 27;
    else if (strikeAt !== undefined) this.dogStrikes.delete(e.id);
    if (phase !== undefined) {
      this.dogPhase = phase < 0.5 ? phase * 0.8 : 0.4 + (phase - 0.5) * 1.2;
      const strike = phase >= 0.5 ? 1 - clamp01((phase - 0.68) / 0.32) : 0;
      // The embedded clip owns the four legs and body. A second limb pose
      // on its recovery lifted the forequarters and dragged the rear paws.
      p.head = -0.05 * strike;
      p.jaw = 0.75 * strike;
      p.airborne = phase > 0.56 && phase < 0.86;
      // Give the authored spring a world-space arc; its in-place paw sweep
      // otherwise crosses the floor while the contact solver is released.
      this.lift = 0.35 * Math.sin(Math.PI * clamp01((phase - 0.5) / 0.4));
      return p;
    }
    if (speed > 0.06) {
      p.pitch = Math.sin(gaitPhase * Math.PI * 2) * 0.08;
      p.head = -0.06;
    }
    return speed > 0.06 ? p : undefined;
  }
  private lionPose(m: MoveInput): AnimalPose | undefined {
    const { renderTick, speed, gaitPhase, b, a, dead, t, windup, travel, grabbing } = m,
      p = this.pose;
    if (dead || !b) return speed > 0.06 ? this.stalk(p, gaitPhase, 0.4) : undefined;
    if (a && !grabbing && (a.move === 'lion.pounce' || a.move === 'lion.flank')) {
      if (a.stage === 'telegraph') {
        // Crouch low, head down and forward, a short butt wiggle in the last half.
        p.crouch = 0.26 * windup;
        p.pitch = -0.1 * windup;
        p.head = -0.28 * windup;
        p.hind = 0.25 * windup;
        p.front = -0.12 * windup;
        p.roll = windup > 0.5 ? Math.sin(t * 34) * 0.07 * (windup - 0.5) * 2 : 0;
      } else if (a.stage === 'active') {
        // Leap: nose up on take-off, down to the landing; forelegs reach, hind legs stretch out behind.
        const f = travel;
        p.airborne = true;
        p.pitch = 0.38 * Math.cos(Math.PI * f);
        p.front = 0.95;
        p.hind = -0.75 * (1 - f * 0.5);
        p.head = -0.1;
        p.jaw = 0.6;
      } else {
        // A missed or broken leap leaves the lion low and visibly dazed for
        // the punish window, rather than returning to its idle pose at once.
        const remaining = clamp01((a.recoveryUntil - renderTick) / 18);
        p.crouch = 0.24 * remaining;
        p.pitch = -0.16 * remaining;
        p.head = -0.24 * remaining;
        p.roll = Math.sin(t * 5) * 0.09 * remaining;
      }
      return p;
    }
    if (a?.move === 'lion.roar') {
      const k = a.stage === 'telegraph' ? windup : a.stage === 'recovery' ? 1 - clamp01((renderTick - (a.recoveryUntil - 120)) / 60) : 1;
      p.head = 0.42 * k;
      p.jaw = 0.9 * k;
      p.pitch = 0.12 * k;
      p.crouch = 0.05 * k;
      p.front = -0.1 * k;
      return p;
    }
    if (grabbing) {
      // Pin: reared onto the courier, forelegs on her, jaw snapping.
      p.pitch = 0.32;
      p.front = 0.75;
      p.head = -0.25 + Math.sin(t * 9) * 0.08;
      p.jaw = 0.35 + 0.35 * Math.sin(t * 9);
      return p;
    }
    // Stalk: low, slow, rolling shoulders, head level and low; a bounding run pitches the spine with the stride.
    if (speed > 5) {
      p.pitch = Math.sin(gaitPhase * Math.PI * 2) * 0.1;
      p.head = -0.08;
      return p;
    }
    if (speed > 0.06) return this.stalk(p, gaitPhase, m.stalkWeight ?? 0.6);
    return undefined;
  }
  private flamingoPose(m: MoveInput): AnimalPose | undefined {
    const { e, renderTick, a, dead, t, windup, travel } = m,
      p = this.pose;
    // Ordinary pursuit is a grounded walk. Only the authored flock dive
    // takes off; previously arena engagement lifted every bird into cruise,
    // so the contact solver correctly released its feet while it skated.
    const flight = !!a && a.move === 'flamingo.dive' && a.stage !== 'recovery';
    let target = 0;
    if (flight) {
      target = flamingoCruise + Math.sin(t * 1.3) * 0.25;
      if (a.stage === 'telegraph') target = flamingoCruise + 0.9 * windup;
      else if (a.stage === 'active')
        target = flamingoCruise + 0.9 - (flamingoCruise + 0.5) * Math.sin(Math.PI * Math.min(1, travel * 1.05));
      const pad = a.impactTick !== undefined && m.landingIndex !== undefined ? this.herdLandings[m.landingIndex] : undefined;
      if (a.impactTick !== undefined && pad) {
        target = flamingoCruise * Math.min(1, Math.hypot(e.transform.x - pad.x, e.transform.z - pad.z) / 3);
        // The lane impact happens before the return to the landing pad. Keep
        // the peck low during that beat, then climb for the return flight.
        target *= ease((renderTick - a.impactTick - 8) / 16);
      }
    }
    const h = this.heights.get(e.id) ?? flightState(renderTick);
    const dt = Math.max(0, Math.min(0.1, (renderTick - h.tick) / 60));
    // Keep the same continuous render state across take-off, dive and landing.
    // Snapping to the active arc teleported a partially climbed bird by 1.69 m.
    const diving = a?.move === 'flamingo.dive' && a.stage === 'active' && a.impactTick === undefined;
    const impact = a?.move === 'flamingo.dive' && a.impactTick !== undefined && renderTick - a.impactTick < 24;
    const landing = a?.move === 'flamingo.dive' && a.stage === 'recovery';
    h.y += (target - h.y) * (1 - Math.exp(-dt * (impact ? 8 : dead || diving ? 6 : landing ? 1 + 5 * clamp01((renderTick - a.recoveryUntil + 120) / 50) : 2.2)));
    h.pitch += ((diving ? -0.55 + 0.2 * travel : 0.08) - h.pitch) * (1 - Math.exp(-dt * 6));
    h.tick = renderTick;
    this.heights.set(e.id, h);
    this.lift = h.y;
    if (h.y > 0.15) {
      h.touch = undefined;
      this.flamingoFlight(m, h, diving);
    } else if (landing) this.flamingoTouchdown(h, renderTick);
    // Stage switches change these targets at once. Critically damped springs carry the long legs, neck and
    // wings through every switch without a jump in speed.
    const pull = 7.5;
    for (const key of ['hind', 'pitch', 'wing', 'head'] as const) {
      const spring = h.springs[key],
        gap = spring[0] - (p.airborne || key === 'wing' || key === 'head' ? p[key] : 0),
        kept = spring[1] + pull * gap,
        fade = Math.exp(-pull * dt);
      p[key] = spring[0] += (gap + kept * dt) * fade - gap;
      spring[1] = (spring[1] - pull * kept * dt) * fade;
    }
    return p.airborne || p.wing > 0.01 || p.crouch > 0.001 ? p : undefined;
  }
  /** Last centimetres of a landing: the legs take the weight, then the wings fold. */
  private flamingoTouchdown(h: FlightState, renderTick: number): void {
    const p = this.pose;
    p.airborne = h.y > 0.03;
    if (!p.airborne) h.touch ??= renderTick;
    const since = h.touch === undefined ? 0 : (renderTick - h.touch) / 60;
    p.wing = since > 0.12 ? 0 : 1;
    p.flap = 0.3 * Math.sin(since * 16) * Math.exp(-since * 5);
    p.crouch = 0.17 * ease(clamp01(since / 0.16)) * (1 - ease(clamp01((since - 0.16) / 0.45)));
  }
  /** Airborne flamingo: dive swoop, landing recovery, telegraph climb or cruise flaps. */
  private flamingoFlight(m: MoveInput, h: { y: number; pitch: number }, diving: boolean): void {
    const { renderTick, a, t, windup } = m,
      p = this.pose;
    p.airborne = true;
    p.wing = 1;
    p.hind = -1.25 * clamp01(h.y / 0.8);
    if (a?.move === 'flamingo.dive' && a.stage === 'active' && (diving || (a.impactTick !== undefined && renderTick - a.impactTick < 24))) {
      // Swoop: wings swept, nose down into the lane and up out of it.
      const impact = a?.impactTick === undefined ? 0 : ease(1 - clamp01((renderTick - a.impactTick - 8) / 16));
      p.pitch = h.pitch - 0.12 * impact;
      p.wing = 0.55 + 0.25 * impact;
      p.flap = 0.18;
      // Reach the neck into the dive with the long legs trailing, then snap
      // the beak down at the authored impact tick.
      p.head = -0.8 - 0.3 * impact;
      p.hind = -1.15 + 0.2 * impact;
    } else if (a?.move === 'flamingo.dive' && a.stage === 'recovery') {
      // Pull out of the climb, brake with deep beats and reach the feet for the ground.
      const since = (renderTick - (a.recoveryUntil - 120)) / 60;
      p.flap = 0.5 * Math.sin(since * 20) * clamp01(since * 4) * clamp01(0.35 + h.y / 1.6);
      p.pitch = 0.2 * clamp01(h.y);
      p.head = -0.3 * clamp01(h.y);
      p.hind = 0.4 * clamp01(h.y / 0.5);
    } else if (a?.stage === 'telegraph') {
      // Climb and gather: neck recoils while the wings lift into a held pose.
      this.flightPhase = (t * 4.6) % 1;
      p.head = 0.34 * windup;
      p.hind = -0.35;
      p.flap = 0.65 * Math.sin(this.flightPhase * Math.PI * 2) * (1 - windup) + 0.65 * windup;
    } else {
      this.flightPhase = (t * 3) % 1;
      p.flap = Math.sin(this.flightPhase * Math.PI * 2) * 0.75;
      p.pitch = h.pitch;
      p.head = -0.08;
    }
  }
  private gorillaPose(m: MoveInput): AnimalPose | undefined {
    const { renderTick, b, a, dead, windup } = m,
      p = this.pose;
    if (!b || dead) return undefined;
    if (a?.move === 'gorilla.grab-slam') {
      if (a.stage === 'telegraph') {
        p.crouch = 0.16 * windup;
        p.pitch = -0.2 * windup;
        p.front = 0.8 * windup;
        p.head = -0.15 * windup;
      } else {
        const slam = 1 - ease((renderTick - a.activeTick) / 45);
        p.crouch = 0.22 * slam;
        p.pitch = -0.35 * slam;
        p.front = 1.1 * slam;
        p.head = -0.3 * slam;
      }
      return p;
    }
    if (a?.move === 'gorilla.pound') {
      if (a.stage === 'telegraph') {
        p.armsUp = windup;
        p.pitch = 0.3 * windup;
        p.head = 0.15 * windup;
      } else {
        const r = clamp01((renderTick - a.activeTick) / 40);
        const slam = r < 0.15 ? r / 0.15 : 1 - ease((r - 0.15) / 0.85);
        p.armsUp = -0.35 * slam;
        p.pitch = -0.35 * slam;
        p.crouch = 0.18 * slam;
        p.head = -0.2 * slam;
      }
      return p;
    }
    return undefined;
  }
  private elephantPose(m: MoveInput): AnimalPose | undefined {
    const { renderTick, b, a, dead, windup } = m,
      p = this.pose;
    if (!b || dead) return undefined;
    if (a?.move === 'elephant.charge') {
      if (a.stage === 'telegraph') {
        // Trumpet (trunk and head up) and two heavy stamps of the left foreleg.
        const s = Math.sin(clamp01((renderTick - a.startTick) / Math.max(1, a.activeTick - a.startTick)) * Math.PI * 4);
        p.trunk = 1.1 * ease(windup * 2);
        p.head = 0.22 * ease(windup * 2);
        p.jaw = 0.5 * ease(windup * 2);
        p.stamp = Math.max(0, s);
        p.pitch = 0.05 * Math.max(0, s);
      } else if (a.stage === 'active') {
        p.head = -0.16;
        p.trunk = -0.25;
        p.pitch = -0.04;
      }
      return p;
    }
    return undefined;
  }
  /** Death immediately grounds the sim body. Continue from the visible perch
   * or grab until gravity brings the pose down to the resting surface. */
  monkeyDrop(e: Pick<EntitySnapshot, 'id' | 'squashed' | 'corpse'>, dead: boolean, tick: number, transform: Matrix4) {
    const previous = this.monkeyRelease.get(e.id);
    const x = transform.elements[12], y = transform.elements[13], z = transform.elements[14];
    if (!dead) {
      if (previous) {
        previous.tick = tick;
        previous.x = x;
        previous.y = y;
        previous.z = z;
      } else this.monkeyRelease.set(e.id, { tick, x, y, z });
      return;
    }
    if (!previous) return;
    const elapsed = Math.max(0, tick - previous.tick) / 60;
    const gravity = 9.81;
    const fallY = previous.y - 0.5 * gravity * elapsed * elapsed;
    if (e.squashed || e.corpse || fallY <= y) {
      this.monkeyRelease.delete(e.id);
      return;
    }
    const progress = elapsed / Math.sqrt((2 * (previous.y - y)) / gravity);
    transform.setPosition(previous.x + (x - previous.x) * progress, fallY, previous.z + (z - previous.z) * progress);
  }

  private monkeyPose(m: MoveInput): AnimalPose | undefined {
    const { b, a, dead, t, windup, travel, grabbing } = m,
      p = this.pose;
    if (!b || dead) return undefined;
    if (a?.move === 'monkey.grab' && a.stage === 'active') {
      this.lift = Math.sin(Math.PI * travel) * 1.1;
      p.airborne = this.lift > 0.05;
      p.front = 1.1;
      p.hind = -0.6;
      p.pitch = 0.25 * Math.cos(Math.PI * travel);
      return p;
    }
    if (grabbing) {
      // Cling: up on the courier's side, limbs wrapped, body shaking as it pulls.
      this.lift = 0.38;
      p.airborne = true;
      p.front = 1.3;
      p.hind = 0.9;
      p.pitch = -0.22;
      p.roll = Math.sin(t * 22) * 0.16;
      p.head = Math.sin(t * 11) * 0.2;
      p.jaw = 0.5 + 0.4 * Math.sin(t * 15);
      return p;
    }
    if (a?.move === 'monkey.grab' && a.stage === 'telegraph') {
      p.crouch = 0.1 * windup;
      p.pitch = -0.15 * windup;
      p.hind = 0.3 * windup;
      return p;
    }
    return undefined;
  }
  private stalk(p: AnimalPose, phase: number, weight: number): AnimalPose {
    const s = Math.sin(phase * Math.PI * 2);
    p.crouch = 0.11 * weight;
    p.head = -0.16 * weight;
    p.pitch = -0.03 * weight;
    p.roll = s * 0.07 * weight;
    return p;
  }
  /** Forget per-figure state for entities no longer drawn. */
  prune(renderTick: number): void {
    for (const [id, h] of this.heights) if (renderTick - h.tick > 120 || renderTick < h.tick) this.heights.delete(id);
  }
}
