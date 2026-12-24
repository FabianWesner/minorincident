import { flamingoDive, flightState, type FlightState } from './motion/flamingoDive';
import type { Matrix4 } from 'three';
import type { EntitySnapshot } from '../../sim/world/types';
import { infectedTraits } from '../../data/infected';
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
  /** Lioness: left forepaw raised high and reaching, for the swipe (0..1). */
  swipe?: number;
  /** Hips turned over the planted feet and the chest further round (rad, + brings the right shoulder forward), and the left foot set
   * ahead to brace (0..1). */
  twist?: number;
  brace?: number;
  /** Both forelegs give at the knee over planted feet (rad). */
  knees?: number;
  /** Flying bird: wrists drawn in as the wings come up (0..1). */
  furl?: number;
  /** Elephant trunk raised (rad), its tip curled, the neck and trunk turned sideways and the ears spread. */
  trunk: number;
  tip: number;
  turn: number;
  sweep: number;
  ears: number;
  /** Flamingo: wings spread (0..1) and beat angle (rad). */
  wing: number;
  flap: number;
  /** How far this pose replaces the clip's own body and legs (0..1). */
  own?: number;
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

/** One frame's inputs for the species poses (one reused object). */
export interface MoveInput {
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
export class AnimalMoves {
  private readonly input = {} as MoveInput;
  private herdLandings: readonly { x: number; z: number }[] = [];
  constructor(private readonly epochs: EpochClock = fixedEpoch) {}
  /** Authored landing points by arena slot; an empty list leaves flying actors at their simulated destination. */
  setHerdLandings(points: readonly { x: number; z: number }[]): void {
    this.herdLandings = points;
  }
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
    swipe: 0,
    twist: 0,
    brace: 0,
    knees: 0,
    furl: 0,
    trunk: 0,
    tip: 0,
    turn: 0,
    sweep: 0,
    ears: 0,
    wing: 0,
    flap: 0,
    own: 0,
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
  sample(
    e: EntitySnapshot,
    renderTick: number,
    speed: number,
    gaitPhase: number,
    traits?: { stalkWeight?: number; landingIndex?: number },
  ): AnimalPose | undefined {
    this.lift = 0;
    this.flightPhase = -1;
    this.dogPhase = -1;
    const species = animalSpecies(e);
    // The infected lion and lioness act everything on their own atlas rows (motion/lionPoses.ts).
    if (!species || species === 'zebra' || infectedTraits(e.archetype)?.view?.ownRows) return undefined;
    const p = this.pose;
    p.crouch =
      p.pitch =
      p.roll =
      p.head =
      p.jaw =
      p.front =
      p.hind =
      p.armsUp =
      p.stamp =
      p.trunk =
      p.tip =
      p.turn =
      p.sweep =
      p.ears =
      p.wing =
      p.flap =
      p.own =
      p.swipe =
      p.twist =
      p.brace =
      p.knees =
      p.furl =
        0;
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
    Object.assign(m, {
      e,
      renderTick,
      speed,
      gaitPhase,
      b,
      a,
      dead,
      t,
      windup,
      travel,
      grabbing,
      stalkWeight: traits?.stalkWeight,
      landingIndex: traits?.landingIndex,
    });
    if (species === 'dog') return this.dogPose(m);
    if (species === 'lion') return this.lionPose(m);
    if (species === 'flamingo') return this.flamingoPose(m);
    if (species === 'gorilla') return this.gorillaPose(m);
    if (species === 'elephant') return this.elephantPose(m);
    return this.monkeyPose(m);
  }
  private dogPose(m: MoveInput): AnimalPose | undefined {
    const { e, renderTick, b, dead } = m,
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
      // The embedded clip owns the whole body. A second limb pose on its recovery dragged the
      // rear paws, and an opened jaw over the bite kept the mouth from ever closing.
      p.airborne = phase > 0.56 && phase < 0.86;
      // Give the authored spring a world-space arc; its in-place paw sweep
      // otherwise crosses the floor while the contact solver is released.
      this.lift = 0.35 * Math.sin(Math.PI * clamp01((phase - 0.5) / 0.4));
      return p;
    }
    // The gait rows carry the whole stride. Rocking the pelvis over them lifts planted paws off the ground.
    return undefined;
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
        // Leap: out of the crouch, nose up, then forelegs reach for the ground and the body gathers to land.
        const f = travel,
          off = ease(f / 0.3),
          land = ease((f - 0.7) / 0.3),
          mix = (from: number, air: number, to: number) => from + (air - from) * off + (to - air) * land;
        p.airborne = f > 0.04 && f < 0.92;
        this.lift = 0.3 * Math.sin(Math.PI * f);
        p.crouch = mix(0.26, 0, 0.15);
        p.pitch = mix(-0.1, 0.38 * Math.cos(Math.PI * f), -0.08);
        p.front = mix(-0.12, 0.95, 0.1);
        p.hind = mix(0.25, -0.75 * (1 - f * 0.5), 0.1);
        p.head = mix(-0.28, -0.1, -0.2);
        p.jaw = mix(0, 0.9, 0.3);
      } else {
        // A missed or broken leap leaves the lion low and visibly dazed for
        // the punish window, rather than returning to its idle pose at once.
        const remaining = clamp01((a.recoveryUntil - renderTick) / 18);
        p.crouch = 0.15 * remaining;
        p.pitch = -0.08 * remaining;
        p.front = 0.1 * remaining;
        p.hind = 0.1 * remaining;
        p.jaw = 0.3 * remaining;
        p.head = -0.2 * remaining;
        p.roll = Math.sin(t * 5) * 0.09 * remaining;
      }
      return p;
    }
    if (a?.move === 'lion.swipe' && !grabbing) {
      // Weight back and one forepaw raised high, then a fast rake down and across.
      const since = renderTick - a.activeTick,
        rake = ease(since / 8),
        over = ease((since - 16) / 24),
        up = a.stage === 'telegraph' ? windup : 1 - rake;
      p.swipe = up - 0.2 * rake * (1 - over);
      p.pitch = 0.1 * up;
      p.roll = -0.2 * up + 0.22 * rake * (1 - over);
      p.head = 0.1 * up - 0.2 * rake * (1 - over);
      p.jaw = 0.55 * up + 0.8 * rake * (1 - over);
      // The sole solver would pull the raised paw back to the road.
      p.airborne = p.swipe > 0.08;
      return p;
    }
    if (a?.move === 'lion.roar') {
      const k = a.stage === 'telegraph' ? windup : a.stage === 'recovery' ? ease((a.recoveryUntil - renderTick) / 30) : 1;
      p.head = 0.28 * k;
      p.jaw = 0.9 * k;
      p.pitch = 0.12 * k;
      p.crouch = 0.05 * k;
      p.front = -0.1 * k;
      return p;
    }
    if (grabbing) {
      // Pin: reared onto the courier, forelegs on her, jaw snapping.
      const maul = Math.sin(t * 9);
      p.pitch = 0.22 + 0.07 * maul;
      p.crouch = 0.14 - 0.04 * maul;
      p.front = 0.42;
      p.stamp = 0.35 * Math.max(0, Math.sin(t * 4.5));
      p.roll = 0.12 * Math.sin(t * 4.5);
      p.head = -0.25 + maul * 0.2;
      p.jaw = 0.5 + 0.45 * maul;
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
    const h = this.heights.get(m.e.id) ?? flightState(m.renderTick),
      flying = flamingoDive(h, m, this.pose, this.herdLandings);
    this.heights.set(m.e.id, h);
    this.lift = h.y;
    // The flight layer owns the body in the air; hold one frame of the clip below it.
    if (this.pose.airborne) this.flightPhase = 0.25;
    return flying ? this.pose : undefined;
  }
  private gorillaPose(m: MoveInput): AnimalPose | undefined {
    const { renderTick, b, a, dead, windup } = m,
      p = this.pose;
    if (!b || dead) return undefined;
    if (a?.move === 'gorilla.grab-slam') {
      if (a.stage === 'telegraph') {
        p.crouch = 0.16 * windup;
        p.pitch = -0.2 * windup;
        p.head = -0.15 * windup;
      } else {
        const slam = 1 - ease((renderTick - a.activeTick) / 45);
        p.crouch = 0.12 * slam;
        p.pitch = -0.16 * slam;
        p.head = -0.3 * slam;
      }
      return p;
    }
    if (a?.move === 'gorilla.grab-throw') {
      // Digs in under the load, winds hips and chest back to the right with the left foot set ahead, and unwinds from the
      // hips up through the release; the trunk follows the arms down before he settles.
      const t = renderTick - a.startTick,
        hit = a.activeTick - a.startTick,
        dig = ease(t / 14) * (1 - ease((t - 24) / 14)),
        wind = ease((t - 20) / (hit - 28)) * (1 - ease((t - hit + 7) / 11)),
        through = ease((t - hit + 4) / 11) * (1 - ease((t - hit - 14) / 24));
      p.twist = -0.62 * wind + 0.7 * through - 0.15 * dig;
      p.pitch = -0.2 * dig + 0.28 * wind - 0.38 * through;
      p.hind = -p.pitch;
      p.crouch = 0.2 * dig + 0.1 * wind + 0.2 * through;
      p.head = 0.1 * dig - 0.1 * wind + 0.2 * through;
      p.brace = ease((t - 18) / 12) * (1 - ease((t - hit - 16) / 20));
      return p;
    }
    if (a?.move === 'gorilla.pound') {
      if (a.stage === 'telegraph') {
        // The trunk goes down with the fists, not after them.
        const drop = ease((renderTick - a.activeTick + 11) / 11);
        p.pitch = 0.3 * windup * (1 - drop) - 0.35 * drop;
        p.head = 0.15 * windup * (1 - drop) - 0.2 * drop;
        p.crouch = 0.18 * drop;
      } else {
        // The chest runs on down between the planted fists and comes back up; the head nods after it.
        const since = renderTick - a.activeTick,
          slam = 1 - ease((since - 8) / 34),
          give = ease(since / 7) * (1 - ease((since - 9) / 20)),
          nod = ease((since - 4) / 7) * (1 - ease((since - 13) / 20));
        p.pitch = -0.35 * slam - 0.16 * give;
        p.crouch = 0.18 * slam + 0.15 * give;
        p.head = -0.2 * slam - 0.2 * nod;
      }
      return p;
    }
    return undefined;
  }
  private elephantPose(m: MoveInput): AnimalPose | undefined {
    const { renderTick, b, a, dead } = m,
      p = this.pose;
    if (!b || dead || !a) return undefined;
    const u = clamp01((renderTick - a.startTick) / Math.max(1, a.activeTick - a.startTick)),
      // Seconds since the blow, and how much of the pose is left of the recovery.
      after = Math.max(0, renderTick - a.activeTick) / 60;
    if (a.move === 'elephant.charge') {
      if (a.stage === 'telegraph') {
        // Trumpet, two heavy stamps of the left foreleg, then the head comes down behind the tusks.
        const down = ease((u - 0.72) / 0.28),
          up = ease(u * 3) * (1 - down),
          s = u < 0.75 ? Math.max(0, Math.sin((u / 0.75) * Math.PI * 4)) : 0;
        p.trunk = 0.35 * up - 0.45 * down;
        p.tip = 0.15 * up - 0.3 * down;
        p.head = 0.24 * up - 0.3 * down;
        p.jaw = 0.55 * up;
        p.ears = 0.8 * ease(u * 3);
        p.stamp = s;
        p.pitch = 0.07 * s - 0.04 * down;
      } else if (a.stage === 'active') {
        p.head = -0.3;
        p.trunk = -0.45;
        // No pitch: it would press the forefeet into the road; head and trunk do the ducking.
        p.tip = -0.3;
        p.ears = 0.8;
      }
      return p;
    }
    if (a.move === 'elephant.stomp') {
      // Rears onto the hind legs with both forefeet high, and drops its weight on them as the blow lands.
      const span = Math.max(1, a.activeTick - a.startTick),
        reared = (late: number) => {
          const at = (renderTick - late - a.startTick) / span;
          return ease(at / 0.65) * (1 - clamp01((at - 0.86) / 0.14) ** 2);
        },
        rear = a.stage === 'telegraph' ? reared(0) : 0;
      // The knees take the weight, the chest sinks between the shoulders and comes back past level; head and trunk arrive late.
      const landed = a.stage !== 'telegraph',
        sag = (since: number) => (landed && since > 0 ? ease(since / 0.07) * Math.exp(-3.6 * since) * (Math.cos(9 * since) + 0.35) : 0),
        load = sag(after),
        // The rebound lifts chest and head, never the feet off the road.
        weight = after > 0.48 ? 0 : load > 0 ? load : 0.2 * load,
        jolt = 1.5 * sag(after - 0.06);
      p.knees = 0.8 * Math.max(0, weight);
      p.crouch = 0.26 * Math.max(0, weight);
      p.pitch = 0.5 * rear - 0.24 * weight;
      // Rearing, the hind legs stand; the landing tips him over them.
      p.hind = -p.pitch;
      p.front = 0.6 * rear + 0.24 * weight;
      p.stamp = 0.3 * rear * Math.max(0, Math.sin(u * 14));
      p.head = 0.2 * reared(3) - 0.34 * jolt;
      p.trunk = 0.35 * reared(6) - 0.8 * sag(after - 0.12);
      p.tip = 0.25 * reared(9) - 0.8 * sag(after - 0.17);
      p.jaw = 0.6 * rear + 0.3 * Math.max(0, jolt);
      p.ears = 0.9 * rear + 0.7 * jolt;
      return p;
    }
    if (a.move === 'elephant.swipe') {
      // Winds head and trunk far to one side, then sweeps them across.
      const back = a.stage === 'telegraph' ? ease(u) : 1 - ease(after / 0.14);
      const through = a.stage === 'telegraph' ? 0 : ease(after / 0.14) * (1 - ease((after - 0.3) / 0.3));
      p.turn = 0.36 * back - 0.4 * through;
      p.sweep = 0.85 * back - 1.1 * through;
      p.roll = -0.08 * back + 0.1 * through;
      p.head = -0.12 * (back + through);
      p.trunk = -0.2 * back + 0.25 * through;
      p.tip = -0.4 * back - 0.6 * through;
      p.jaw = 0.4 * through;
      p.ears = 0.6 * back;
      return p;
    }
    if (a.move === 'elephant.trumpet') {
      // Trunk straight up, mouth wide and ears spread, held with a tremble.
      const k = a.stage === 'telegraph' ? ease(u / 0.45) : 1 - ease((after - 0.25) / 0.35),
        shake = Math.sin(renderTick * 0.9) * 0.04 * k;
      p.head = 0.28 * k + shake;
      p.trunk = 0.45 * k;
      p.tip = 0.3 * k + shake * 3;
      p.jaw = 0.75 * k;
      p.ears = k + shake * 3;
      p.pitch = 0.08 * k;
      p.hind = -p.pitch;
      return p;
    }
    return undefined;
  }
  /** Death immediately grounds the sim body. Continue from the visible perch
   * or grab until gravity brings the pose down to the resting surface. */
  monkeyDrop(e: Pick<EntitySnapshot, 'id' | 'squashed' | 'corpse'>, dead: boolean, tick: number, transform: Matrix4) {
    const previous = this.monkeyRelease.get(e.id);
    const x = transform.elements[12],
      y = transform.elements[13],
      z = transform.elements[14];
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
      // Out of the crouch into the stretched leap, and the hands come down ahead of the feet.
      const leap = ease(travel / 0.4) * (1 - 0.7 * ease((travel - 0.7) / 0.3));
      p.front = 0.28 + 0.82 * leap;
      p.hind = 0.3 - 0.9 * leap;
      p.pitch = (-0.15 + 0.4 * Math.cos(Math.PI * travel) * ease(travel / 0.3)) * (1 - ease((travel - 0.6) / 0.4));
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
      p.crouch = 0.06 * windup;
      p.pitch = -0.15 * windup;
      p.front = 0.28 * windup;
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
