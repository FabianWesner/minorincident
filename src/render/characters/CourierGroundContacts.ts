import { swingTravel } from './motion/pose';
import { Quaternion, Vector3, type Object3D } from 'three';
import type { CharacterRig } from './rig';
import { LimbIK } from './LimbIK';
import { DEG, toeOut, twistStep, twistStepMoving, twistPivot, strideHandlesTurn, movingStepSeconds, type GaitStyle } from './GaitStyle';
import { updateWorldTranslation } from './updateWorldTranslation';

export type { GaitStyle } from './GaitStyle';

/** World-locked feet with stepping release. A locked foot never translates or
 * yaws; it leaves the ground only by a gait swing (distance-driven phase) or by a
 * timed step when the body has twisted or drifted too far from it (turns in place,
 * settling after a stop, aim snaps). One foot steps at a time while walking or
 * standing. Swing feet lift on a real knee arc, roll heel-to-toe and land on the
 * current heading, so turns become footwork rather than a rotating pivot. */
interface Swing {
  from: Vector3;
  fromYaw: number;
  fromPitch: number;
  offset: Vector3;
  start: number;
  duration: number;
  gait: boolean;
  u: number;
  knee0: number;
  dip: number;
  land: Vector3 | undefined;
  releaseP: number;
  landingHeight?: number;
  /** Height a crowd shoe has risen to; caps the lift per frame. */
  lifted?: number;
  landYaw?: number;
  last?: Vector3;
  approach?: { from: Vector3; v: Vector3; to: Vector3; u0: number; T: number };
}
interface Foot {
  ik: LimbIK;
  a: number;
  b: number;
  rest: Vector3;
  side: number;
  /** Rest height of this ankle over the left one, for rigs whose ankles differ. */
  rise: number;
  target: Vector3;
  yaw: number;
  pitch: number;
  locked: boolean;
  fresh: boolean;
  planted: Vector3;
  plantYaw: number;
  phase: number;
  swing: Swing | undefined;
  hold?: boolean;
}
const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Per-frame inputs and derived gait values shared by the update steps (one reused object per solver). */
interface FrameState {
  phase: number;
  stride: number;
  run: number;
  weight: number;
  speed: number;
  dt: number;
  style: GaitStyle | undefined;
  s: number;
  ground: number;
  heading: number;
  yawRate: number;
  moving: boolean;
  stopped: boolean;
  stance: number;
  reach: number;
  heelOff: number;
  heelStrike: number;
  strikeWindow: number;
  toe: number;
  heel: number;
  soleDepth: number;
  /** Pelvis target and bounds (settlePelvis). */
  height: number;
  minimumHeight: number;
  /** How low the bent knees of a standing figure may let the pelvis sink: it jumps up when a foot is set down. */
  kneeHeight: number;
  maximumHeight: number;
}
export class CourierGroundContacts {
  private readonly frameState = {} as FrameState;
  private readonly feet: Foot[];
  private readonly origin = new Vector3();
  private readonly forward = new Vector3();
  private readonly frame = new Quaternion();
  private readonly scale = new Vector3();
  private readonly joint = new Vector3();
  private readonly delta = new Vector3();
  private readonly neutral = new Vector3();
  private readonly landing = new Vector3();
  private readonly pole = new Vector3();
  private readonly footFrame = new Quaternion();
  private readonly footPitch = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly bodyForward = new Vector3();
  private readonly lateralAxis = new Vector3(0, 0, 1);
  private readonly sole: number;
  private pelvisHeight: number | undefined;
  private heading: number | undefined;
  private moving = false;
  private time = 0;
  private lastLanding = -1;
  private shift = 0;
  /** Diagnostics for tests and evidence: pivot clamps on locked feet, steps taken. */
  pivots = 0;
  steps = 0;
  /** Roundhouse pivot (set by the animator for the spin): the lead (left) foot stays planted and turns on its ball
   * with the body; the right foot lifts and circles with the hips, landing as a short step when the spin ends. */
  pivot = false;
  private pivoting = false;
  /** `scaleNode` carries the leg-length world scale (crowd skeletons keep the asset scale below the instance frame). */
  constructor(
    private rig: CharacterRig,
    private scaleNode: Object3D = rig.root,
    neutralFeet = false,
    ownAnkles = false,
  ) {
    rig.root.updateWorldMatrix(true, true);
    rig.root.getWorldPosition(this.origin);
    rig.root.getWorldQuaternion(this.frame);
    const scale = scaleNode.getWorldScale(this.scale).y;
    this.sole = (rig.footL.getWorldPosition(this.joint).y - this.origin.y) / scale;
    this.feet = (['L', 'R'] as const).map((side, index) => {
      const upper = rig[`leg${side}`],
        middle = rig[`shin${side}`],
        end = rig[`foot${side}`];
      const rest = (neutralFeet ? end : upper)
        .getWorldPosition(new Vector3())
        .sub(this.origin)
        .applyQuaternion(this.frame.clone().invert())
        .divideScalar(scale);
      return {
        ik: new LimbIK(upper, middle, end),
        a: middle.position.length(),
        b: end.position.length(),
        rest,
        side: index === 0 ? 1 : -1,
        rise: ownAnkles ? (end.getWorldPosition(this.joint).y - this.origin.y) / scale - this.sole : 0,
        target: new Vector3(),
        yaw: 0,
        pitch: 0,
        locked: false,
        fresh: true,
        planted: new Vector3(),
        plantYaw: 0,
        phase: -1,
        swing: undefined,
      };
    });
  }
  /** Crowds share one off-scene skeleton per batch: a figure that changes batch (LOD) keeps its contacts on the new skeleton. */
  rebind(rig: CharacterRig, scaleNode: Object3D): void {
    if (rig === this.rig) return;
    this.rig = rig;
    this.scaleNode = scaleNode;
    (['L', 'R'] as const).forEach((side, i) => {
      this.feet[i].ik = new LimbIK(rig[`leg${side}`], rig[`shin${side}`], rig[`foot${side}`]);
    });
  }
  /** Contacts resume from the clip pose on the next grounded frame. */
  reset(): void {
    this.pivoting = false;
    for (const foot of this.feet) {
      foot.locked = false;
      foot.fresh = true;
      foot.swing = undefined;
      foot.phase = -1;
    }
    this.heading = undefined;
    this.moving = false;
    this.pelvisHeight = undefined;
    this.shift = 0;
  }
  readonly contactDimensions = () => ({ sole: this.sole, feet: this.feet.map(f => ({ a: f.a, b: f.b })) });
  swinging(index: number) {
    return !!this.feet[index].swing;
  }
  /** Ankle target (world), yaw, pitch and lock state of foot `index`, for tests and evidence. */
  contact(index: number): { target: Vector3; anchor: Vector3; yaw: number; locked: boolean; pitch: number; rise: number } {
    const f = this.feet[index];
    return { target: f.target, anchor: f.planted, yaw: f.yaw, locked: f.locked, pitch: f.pitch, rise: f.rise * this.frameState.s };
  }
  /** Enter detailed footwork from the far solver without blending a planted shoe toward the clip. */
  inherit(phase: number, contacts: { target: Vector3; yaw: number }[]): void {
    for (const [i, foot] of this.feet.entries()) {
      foot.target.copy(contacts[i].target);
      foot.planted.copy(foot.target);
      foot.yaw = foot.plantYaw = contacts[i].yaw;
      foot.pitch = 0;
      foot.phase = (phase + i * 0.5) % 1;
      foot.fresh = false;
      foot.locked = true;
      foot.swing = undefined;
    }
  }
  /** Full-body actions keep their authored leg pose, but neither shoe may pass through the floor. */
  groundPose(): void {
    const rig = this.rig;
    rig.root.updateWorldMatrix(true, true);
    const floor = this.origin.setFromMatrixPosition(rig.root.matrixWorld).y,
      s = this.scaleNode.getWorldScale(this.scale).y;
    let deficit = 0;
    for (const foot of this.feet) {
      this.joint.setFromMatrixPosition(foot.ik.end.matrixWorld);
      foot.ik.end.getWorldQuaternion(this.footFrame);
      for (const x of [-0.05, 0.085])
        deficit = Math.max(
          deficit,
          floor -
            this.delta
              .set(x * s, -this.sole * s, 0)
              .applyQuaternion(this.footFrame)
              .add(this.joint).y,
        );
    }
    if (deficit > 1e-4) {
      rig.hip.position.y += deficit / rig.hip.parent!.getWorldScale(this.scale).y;
      updateWorldTranslation(rig.hip);
    }
  }
  /** Keep the authored pelvis and knee direction while lifting a penetrating shoe. */
  groundProneRise(): void {
    this.rig.root.updateWorldMatrix(true, true);
    const floor = this.origin.setFromMatrixPosition(this.rig.root.matrixWorld).y,
      s = this.scaleNode.getWorldScale(this.scale).y;
    for (const foot of this.feet) {
      const ik = foot.ik;
      this.joint.setFromMatrixPosition(ik.end.matrixWorld);
      ik.end.getWorldQuaternion(this.footFrame);
      let deficit = 0;
      for (const x of [-0.05, 0.085])
        deficit = Math.max(
          deficit,
          floor -
            this.delta
              .set(x * s, -this.sole * s, 0)
              .applyQuaternion(this.footFrame)
              .add(this.joint).y,
        );
      if (deficit <= 1e-4) continue;
      this.neutral.setFromMatrixPosition(ik.upper.matrixWorld);
      this.landing.setFromMatrixPosition(ik.middle.matrixWorld);
      this.forward.copy(this.joint).sub(this.neutral).normalize();
      this.pole
        .copy(this.landing)
        .sub(this.neutral)
        .addScaledVector(this.forward, -this.delta.copy(this.landing).sub(this.neutral).dot(this.forward))
        .normalize();
      this.joint.y += deficit;
      ik.solve(this.joint, this.pole, this.footFrame, 1, true);
    }
  }
  update(
    phase: number,
    stride: number,
    run: number,
    weight: number,
    speed: number,
    dt: number,
    style?: GaitStyle,
    worldReady = false,
    travel?: { x: number; z: number },
  ): void {
    this.time += dt;
    const c = this.beginFrame(phase, stride, run, weight, speed, dt, style, worldReady, travel);
    this.catchUpPlants(c);
    // A stop mid-swing finishes as a short timed step.
    if (c.stopped) this.finishStoppedSwings(c);
    this.releaseGait(c);
    this.takeTimedSteps(c);
    this.advanceFeet(c);
    this.settlePelvis(c);
    this.solveLegs(c);
    this.liftSunkSoles(c);
  }
  /** Frame decomposition, heading, gait state and the per-frame gait constants. */
  private beginFrame(
    phase: number,
    stride: number,
    run: number,
    weight: number,
    speed: number,
    dt: number,
    style: GaitStyle | undefined,
    worldReady: boolean,
    travel: { x: number; z: number } | undefined,
  ): FrameState {
    const rig = this.rig,
      c = this.frameState;
    if (!worldReady) rig.root.updateWorldMatrix(true, true);
    rig.root.matrixWorld.decompose(this.origin, this.frame, this.scale);
    if (this.scaleNode !== rig.root) this.scaleNode.matrixWorld.decompose(this.joint, this.footFrame, this.scale);
    const s = this.scale.y,
      ground = this.origin.y + this.sole * s;
    this.forward.set(1, 0, 0).applyQuaternion(this.frame);
    this.forward.y = 0;
    this.forward.normalize();
    const heading = Math.atan2(-this.forward.z, this.forward.x);
    this.bodyForward.copy(this.forward);
    // Twin-stick movement: retain the toes/knees' body heading while steps land along actual travel.
    // Backward travel becomes backpedaling; lateral travel becomes a side step. Locked soles stay in world space.
    if (travel && Math.hypot(travel.x, travel.z) > 0.05) this.forward.set(travel.x, 0, travel.z).normalize();
    const alignment = travel ? this.forward.dot(this.bodyForward) : 1;
    const yawRate = this.heading === undefined ? 0 : wrap(heading - this.heading) / Math.max(dt, 1e-4);
    this.heading = heading;
    const moving = speed > (this.moving ? 0.06 : 0.16),
      stopped = !moving && this.moving;
    this.moving = moving;
    // Shorter support through a side step keeps the trailing knee under the hip.
    const lateral = 1 - alignment * alignment;
    const stance = (style?.stance ?? 0.52 - 0.25 * run) * (1 - 0.22 * lateral),
      reach = (this.feet[0].a + this.feet[0].b) * s;
    Object.assign(c, { phase, stride, run, weight, speed, dt, style, s, ground, heading, yawRate, moving, stopped, stance, reach });
    // Heel-off/strike angles shrink at run: its stance lasts ~0.1 s, so the rolls would otherwise snap.
    c.heelOff = (24 - 8 * run) * DEG * alignment * (style?.footRoll ?? 1);
    c.heelStrike = (10 - 4 * run) * DEG * alignment * (style?.footRoll ?? 1);
    c.strikeWindow = stance * (0.18 + 0.22 * run);
    c.toe = (style?.shoe?.toe ?? style?.toe ?? 0.085) * s;
    c.heel = (style?.shoe?.heel ?? style?.heel ?? 0.05) * s;
    c.soleDepth = this.sole * s;
    return c;
  }
  private legLength(c: FrameState, foot: Foot, knee: number): number {
    return Math.sqrt(foot.a ** 2 + foot.b ** 2 + 2 * foot.a * foot.b * Math.cos(knee)) * c.s;
  }
  /** Knee flexion for a hip-to-ankle distance (world). */
  private kneeOf(c: FrameState, foot: Foot, distance: number): number {
    const d = Math.min(distance / c.s, foot.a + foot.b);
    return Math.PI - Math.acos(Math.max(-1, Math.min(1, (foot.a ** 2 + foot.b ** 2 - d * d) / (2 * foot.a * foot.b))));
  }
  private kneeNow(c: FrameState, foot: Foot): number {
    return this.kneeOf(c, foot, this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld).distanceTo(foot.target));
  }
  private drag(c: FrameState, foot: Foot): number {
    return c.style?.drag && this.feet.indexOf(foot) === c.style.dragFoot ? c.style.drag : 0;
  }
  /** Swing knee peaks (chibi legs: a readable arc, not motion-capture clearance). */
  private peakKnee(c: FrameState, gait: boolean, foot: Foot): number {
    return (gait ? (68 + 17 * c.run) * (c.style?.knee ?? 1) * (1 - 0.55 * this.drag(c, foot)) : 50) * DEG;
  }
  private neutralOf(c: FrameState, foot: Foot, out: Vector3): Vector3 {
    out
      .set(foot.rest.x, 0, foot.rest.z + (Math.sign(foot.rest.z) * (c.style?.widen ?? 0)) / c.s)
      .multiplyScalar(c.s)
      .applyQuaternion(this.frame)
      .add(this.origin);
    if (c.style?.plantOffset) {
      out.x += c.style.plantOffset.x;
      out.z += c.style.plantOffset.z;
    }
    out.y = c.ground;
    return out;
  }
  /** Where the gait plants this foot at phase `p` (world). */
  private gaitPlant(c: FrameState, foot: Foot, p: number, out: Vector3): Vector3 {
    return this.neutralOf(c, foot, out).addScaledVector(this.forward, c.moving ? c.stride * (c.stance / 2 - Math.min(p, c.stance)) : 0);
  }
  private lock(c: FrameState, foot: Foot, yaw: number): void {
    foot.locked = true;
    foot.swing = undefined;
    foot.planted.copy(foot.target);
    foot.planted.y = c.ground;
    foot.plantYaw = foot.yaw = yaw;
  }
  /** Ankle offset (foot frame) when the foot rests on its heel, pitched `phi` toes-up. */
  private strikeDelta(c: FrameState, phi: number, out: Vector3): Vector3 {
    const { heel, soleDepth } = c;
    return out.set(
      heel * Math.cos(phi) - soleDepth * Math.sin(phi) - heel,
      heel * Math.sin(phi) + soleDepth * Math.cos(phi) - soleDepth,
      0,
    );
  }
  /** A timed (non-gait) step of `duration` seconds from where the foot is now. */
  private step(c: FrameState, foot: Foot, duration: number): void {
    foot.swing = {
      from: foot.target.clone(),
      fromYaw: foot.yaw,
      fromPitch: foot.pitch,
      offset: new Vector3(),
      start: this.time,
      duration,
      gait: false,
      u: 0,
      knee0: this.kneeNow(c, foot),
      dip: 0,
      land: undefined,
      releaseP: 0,
    };
    foot.locked = false;
    this.steps++;
  }
  /** Fresh contacts lock where they are; a plant the body has left behind catches up. */
  private catchUpPlants(c: FrameState): void {
    for (const foot of this.feet) {
      // Fresh contacts (first frame, after riding/kicks, teleports): lock where the foot is now.
      if (foot.fresh) {
        foot.target.setFromMatrixPosition(foot.ik.end.matrixWorld);
        foot.pitch = 0;
        this.lock(c, foot, c.heading + toeOut * foot.side);
        foot.fresh = false;
      }
      if (!foot.locked) continue;
      this.delta.copy(foot.planted).sub(this.neutralOf(c, foot, this.neutral));
      this.delta.y = 0;
      if (this.delta.length() > c.reach * 1.1) {
        // Crowds never teleport a planted foot: it catches up with a quick step instead.
        if (c.style?.maxSwing) {
          // A body that has come to a halt takes them one after the other: with both in the air it hung over the road.
          if (c.moving || this.delta.length() > c.reach * 1.7 || this.trailing(c) === foot) this.step(c, foot, 0.12);
        } else {
          foot.target.copy(this.neutral);
          foot.pitch = 0;
          this.lock(c, foot, c.heading + toeOut * foot.side);
        }
      }
    }
  }
  /** The planted foot furthest from its place under a halted body, once the other one is down. */
  private trailing(c: FrameState): Foot | undefined {
    const [a, b] = this.feet;
    if (!a.locked || !b.locked) return undefined;
    const drift = (foot: Foot) => {
      this.neutralOf(c, foot, this.landing);
      return Math.hypot(foot.planted.x - this.landing.x, foot.planted.z - this.landing.z);
    };
    return drift(a) > drift(b) ? a : b;
  }
  private finishStoppedSwings(c: FrameState): void {
    // When braking in flight, the lower shoe lands first. Without a
    // descending path both legs start a second knee lift in mid-air.
    const [a, b] = this.feet,
      shoe = c.style?.shoe;
    const lead = shoe && a.swing?.gait && b.swing?.gait ? (a.target.y < b.target.y ? a : b) : null;
    // A crowd figure caught in flight brakes on the shoe ahead of it and brings the other one up after that.
    const flying = !shoe && c.style?.maxSwing && a.swing?.gait && b.swing?.gait,
      brake = flying ? (this.delta.copy(a.target).sub(b.target).dot(this.forward) > 0 ? a : b) : null;
    for (const foot of this.feet) {
      if (!foot.swing?.gait) continue;
      Object.assign(foot.swing, {
        gait: false,
        start: this.time,
        u: 0,
        releaseP: 0,
        land: undefined,
        duration: foot === lead ? shoe!.brakeS : brake ? (foot === brake ? 0.09 : 0.26) : 0.15,
        knee0: this.kneeNow(c, foot),
        fromYaw: foot.yaw,
        fromPitch: foot.pitch,
      });
      if (foot === lead) foot.swing.landingHeight = Math.max(0, foot.target.y - c.ground);
      foot.swing.from.copy(foot.target);
    }
  }
  /** Gait release: a locked foot past its stance fraction swings (release offset keeps it continuous). */
  private releaseGait(c: FrameState): void {
    const { moving, stance, reach } = c;
    for (const [index, foot] of this.feet.entries()) {
      const p = (c.phase + index * 0.5) % 1;
      // Also release a foot the leg can no longer reach (first steps from standstill plant earlier than the cycle would).
      const stretched =
        moving &&
        foot.locked &&
        Math.hypot(foot.planted.x - this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld).x, foot.planted.z - this.joint.z) >
          reach * 0.68;
      // A foot that landed early (maxSwing) waits for its next stance window instead of releasing again at once.
      if (foot.hold && (p <= stance || !moving)) foot.hold = false;
      if (moving && foot.locked && ((p > stance && !foot.hold) || stretched)) {
        this.gaitPlant(c, foot, stance, this.landing);
        foot.swing = {
          from: foot.target.clone(),
          fromYaw: foot.yaw,
          fromPitch: foot.pitch,
          offset: foot.target.clone().sub(this.landing),
          start: this.time,
          duration: 0.12,
          gait: p <= 0.9,
          u: 0,
          knee0: this.kneeNow(c, foot),
          dip: 0,
          land: undefined,
          releaseP: p,
        };
        foot.locked = false;
      }
    }
  }
  /** Twist or drift beyond comfort: the locked foot that most needs a timed step (both feet airborne only in running flight). */
  private stepCandidate(c: FrameState): Foot | undefined {
    const { moving, run, s } = c;
    const anyAir = this.feet.some(f => !f.locked);
    let candidate: Foot | undefined,
      score = 0;
    for (const foot of this.feet) {
      if (!foot.locked) continue;
      const twist = Math.abs(wrap(c.heading + toeOut * foot.side - foot.plantYaw));
      this.delta.copy(foot.planted).sub(this.neutralOf(c, foot, this.neutral));
      // An explicit landing on a step must release a shoe left on the
      // previous tread, even when it is already over the new footprint.
      const precise = !moving && c.style?.plantOffset;
      if (!precise) this.delta.y = 0;
      const drift = this.delta.length() / s,
        limit = moving ? twistStepMoving : twistStep;
      if (!(twist > limit || (!moving && drift > (precise ? 0.016 : 0.055) && this.time - this.lastLanding > 0.08))) continue;
      if (anyAir && twist < twistPivot && !(moving && run > 0.5)) continue;
      if (c.style?.maxSwing && moving && twist < twistPivot && (anyAir || run > 0.5 || strideHandlesTurn(c, foot === this.feet[1])))
        continue;
      const value = twist / limit + drift + (Math.sign(c.yawRate) === foot.side ? 0.1 : 0);
      if (value > score) {
        score = value;
        candidate = foot;
      }
    }
    return candidate;
  }
  /** One timed step at a time, the roundhouse pivot's circling foot, and crowd hops past the pivot limit. */
  private takeTimedSteps(c: FrameState): void {
    let candidate = this.stepCandidate(c);
    if (candidate && this.pivot) candidate = undefined;
    if (this.pivot) {
      const trail = this.feet[1];
      if (!trail.swing) this.step(c, trail, 0.2);
    } else if (this.pivoting) {
      // Spin over: the circling foot finishes as the second half of a short step onto its neutral plant.
      const swing = this.feet[1].swing;
      if (swing) Object.assign(swing, { gait: false, start: this.time - 0.1, duration: 0.2, from: this.feet[1].target.clone() });
    }
    this.pivoting = this.pivot;
    if (candidate) this.step(c, candidate, c.moving ? movingStepSeconds : 0.17);
    // Crowds never pivot a planted foot: past the pivot limit it hops onto the new heading (a quick step, even mid-stride).
    if (!this.pivot && c.style?.maxSwing)
      for (const foot of this.feet)
        if (foot.locked && Math.abs(wrap(c.heading + toeOut * foot.side - foot.plantYaw)) > twistPivot) this.step(c, foot, 0.12);
  }
  /** Swings advance (and land), planted feet hold and roll. */
  private advanceFeet(c: FrameState): void {
    for (const [index, foot] of this.feet.entries()) {
      const p = (c.phase + index * 0.5) % 1,
        previous = foot.phase;
      foot.phase = c.moving ? p : -1;
      const landYaw = c.heading + toeOut * foot.side;
      if (this.pivot && foot.swing && foot === this.feet[1]) {
        // Mid-air, following its neutral spot round the body (u held at the knee-peak half of a step).
        const swing = foot.swing;
        this.neutralOf(c, foot, foot.target);
        swing.land = (swing.land ?? new Vector3()).copy(foot.target);
        foot.yaw = landYaw;
        foot.pitch = 0;
        swing.dip = 0;
        swing.u = 0.5;
      } else if (foot.swing) this.advanceSwing(c, foot, foot.swing, p, previous, landYaw);
      if (foot.locked) this.holdPlant(c, foot, p, landYaw);
    }
  }
  private advanceSwing(c: FrameState, foot: Foot, swing: Swing, p: number, previous: number, landYaw: number): void {
    const { moving, style, toe, heel, soleDepth, heelStrike } = c;
    // Standing steps lift first, then travel and yaw while the sole is clearly off the floor (a foot dragged or twisted
    // within 1.2 cm of the floor is a slide); gait swings and crowd steps keep the full window.
    const clear = !swing.gait && !moving && !style?.maxSwing,
      stepFrom = clear ? 0.3 : 0.12,
      stepSpan = clear ? 0.45 : 0.76;
    // Both progress functions return u = 1 exactly when the swing lands.
    const u = swing.gait ? this.gaitSwing(c, foot, swing, p, previous) : this.timedSwing(c, foot, swing, p, stepFrom, stepSpan);
    const landed = u >= 1;
    // Crowds latch the landing heading late in the swing, so a foot never yaws once it is down.
    if (style?.maxSwing && u >= 0.7) swing.landYaw ??= landYaw;
    foot.yaw = swing.fromYaw + wrap((swing.landYaw ?? landYaw) - swing.fromYaw) * ease((u - stepFrom) / stepSpan);
    // Toes trail at toe-off, then the heel leads into contact.
    const strikePitch = swing.gait || moving ? heelStrike : heelStrike * 0.5;
    foot.pitch = u < 0.5 ? swing.fromPitch * (1 - ease(u / 0.5)) : strikePitch * ease((u - 0.5) / 0.35);
    // A dragged foot keeps its toes down through the swing (the toe scrapes forward, no heel strike).
    const dragged = (swing.gait ? this.drag(c, foot) : 0) * (style?.softSteps ? ease(u / 0.35) : 1);
    if (dragged) foot.pitch += (-(18 * DEG) * Math.sin(Math.PI * u) - foot.pitch) * dragged;
    // The lowest sole point must clear the ground: a pitched foot needs its ankle raised.
    swing.dip = Math.max(
      0,
      foot.pitch < 0
        ? toe * Math.sin(-foot.pitch) - soleDepth * (1 - Math.cos(foot.pitch))
        : heel * Math.sin(foot.pitch) - soleDepth * (1 - Math.cos(foot.pitch)),
    );
    foot.target.y = c.ground + swing.dip;
    swing.u = u;
    if (landed) {
      // The heel contact stays where the swing put it: the plant is that heel's flat-foot ankle.
      if (foot.pitch > 0)
        foot.target.sub(this.strikeDelta(c, foot.pitch, this.delta).applyQuaternion(this.footFrame.setFromAxisAngle(this.up, landYaw)));
      // Plant on the yaw the foot arrived with (a fast turn keeps rotating during the last frames).
      this.lock(c, foot, foot.yaw);
      if (!moving) foot.pitch = 0;
      this.lastLanding = this.time;
    }
  }
  /** Gait swing progress (1 = landed) and its body-space path. */
  private gaitSwing(c: FrameState, foot: Foot, swing: Swing, p: number, previous: number): number {
    const { style, run, stride, stance } = c;
    let landed = previous >= 0 && p < previous;
    // Progress from the release phase: a stance fraction shifting under a walk/run blend must not stall the swing.
    let u = landed ? 1 : Math.max(0, (p - swing.releaseP) / (1 - swing.releaseP));
    if (style?.maxSwing && !landed) {
      // Walking needs a support foot. A run has a flight phase, and forcing
      // an early landing there jumps the older foot ahead of its stride.
      const bothAir = stance >= 0.5 && this.feet.every(f => !f.locked && f.swing);
      const older = bothAir && this.feet.every(f => !f.swing || swing.start <= f.swing.start);
      const limit = older ? Math.min(style.maxSwing, 0.15) : style.maxSwing;
      u = Math.max(u, (this.time - swing.start) / limit);
      if (u >= 1) {
        u = 1;
        landed = true;
        foot.hold = true;
      }
    }
    // Land where the swing arrived (no touchdown jump); the stance holds that plant.
    if (!landed) {
      const x = stride * swingTravel(stance, run, u);
      this.neutralOf(c, foot, foot.target)
        .addScaledVector(this.forward, x)
        .addScaledVector(swing.offset, 1 - ease(u));
      // Commit the arriving shoe through a running bend.
      const bend = style?.shoe && run > 0.45 && Math.abs(c.yawRate) > 0.7;
      if (style?.maxSwing || bend || swing.approach) this.landingApproach(c, foot, swing, u, p, style?.maxSwing ?? Infinity);
    }
    return u;
  }
  /** The last part of the swing approaches a fixed world landing point (Hermite from the current
   * foot velocity to rest), so a turning or running body cannot carry the arriving foot along the ground. */
  private landingApproach(c: FrameState, foot: Foot, swing: Swing, u: number, p: number, maxSwing: number): void {
    const { dt, s, speed, stride, stance } = c;
    if (!swing.approach && u >= 0.6) {
      // Landing point: where the stance will plant this foot when its phase wraps, along the body's current turn.
      // The swing ends at the phase wrap or at the swing time cap, whichever comes first.
      const rate = dt > 0 && u > swing.u ? (u - swing.u) / dt : 0,
        left = Math.max(0, Math.min(((1 - p) * stride) / Math.max(speed, 0.05), maxSwing - (this.time - swing.start)));
      const remain = speed * left,
        turn = Math.max(-1.2, Math.min(1.2, c.yawRate * left));
      const to = new Vector3(foot.rest.x, 0, foot.rest.z)
        .multiplyScalar(s)
        .applyQuaternion(this.footFrame.setFromAxisAngle(this.up, turn).multiply(this.frame))
        .add(this.origin);
      to.addScaledVector(this.landing.copy(this.forward).applyAxisAngle(this.up, turn / 2), remain).addScaledVector(
        this.landing.copy(this.forward).applyAxisAngle(this.up, turn),
        (stride * stance) / 2,
      );
      to.y = c.ground;
      const v = swing.last && dt > 0 ? foot.target.clone().sub(swing.last).divideScalar(dt) : new Vector3();
      v.y = 0;
      v.clampLength(0, 6);
      swing.approach = { from: foot.target.clone(), v, to, u0: u, T: Math.min(0.25, rate > 0 ? (1 - u) / rate : 0.1) };
    }
    const a = swing.approach;
    if (a) {
      const t = Math.min(1, (u - a.u0) / Math.max(1e-4, 1 - a.u0)),
        t2 = t * t,
        t3 = t2 * t,
        h00 = 2 * t3 - 3 * t2 + 1,
        h10 = t3 - 2 * t2 + t,
        h01 = 3 * t2 - 2 * t3;
      foot.target.x = h00 * a.from.x + h10 * a.v.x * a.T + h01 * a.to.x;
      foot.target.z = h00 * a.from.z + h10 * a.v.z * a.T + h01 * a.to.z;
    }
    // A reversal can invalidate the predicted landing during flight. Bound
    // the airborne target relative to the hip, leaving planted feet alone.
    this.neutralOf(c, foot, this.neutral);
    this.delta.copy(foot.target).sub(this.neutral).setY(0);
    const reach = 0.53 * c.reach;
    if (this.delta.lengthSq() > reach * reach) foot.target.addScaledVector(this.delta, reach / this.delta.length() - 1);
    (swing.last ??= new Vector3()).copy(foot.target);
  }
  /** Timed step progress (1 = landed): travel and yaw happen mid-step, once the foot is off the ground. */
  private timedSwing(c: FrameState, foot: Foot, swing: Swing, p: number, stepFrom: number, stepSpan: number): number {
    const u = Math.min(1, (this.time - swing.start) / swing.duration);
    // A takeoff during a braking step invalidates its old landing. Aim a
    // quarter stance ahead and let the shoe support the next stride.
    const restarting = c.style?.shoe && c.moving;
    if (restarting || u < 0.5 || !swing.land) {
      swing.land = this.gaitPlant(c, foot, restarting ? c.stance / 4 : p, swing.land ?? new Vector3());
      if (restarting || (c.style?.maxSwing && c.moving)) swing.land.addScaledVector(this.forward, c.speed * (1 - u) * swing.duration);
      if (restarting && u === 1 && p > c.stance) foot.hold = true;
    }
    foot.target.copy(swing.from).lerp(swing.land, ease((u - stepFrom) / stepSpan));
    return u;
  }
  /** Hold the plant; only the pivot clamp lets a planted foot yaw (counted). Stance feet roll heel to toe. */
  private holdPlant(c: FrameState, foot: Foot, p: number, landYaw: number): void {
    const { stance, toe, soleDepth, heelOff, heelStrike } = c;
    // Roundhouse: the planted lead foot turns with the body on the spot.
    if (this.pivot) foot.plantYaw = landYaw;
    let twist = wrap(landYaw - foot.plantYaw);
    if (Math.abs(twist) > twistPivot) {
      foot.plantYaw += twist - Math.sign(twist) * twistPivot;
      this.pivots++;
      twist = Math.sign(twist) * twistPivot;
    }
    foot.yaw = foot.plantYaw;
    foot.target.copy(foot.planted);
    // Fitted shoes solve the exact tread height after this pass. Pin the
    // horizontal contact here without trapping the pelvis on the old step.
    if (c.style?.shoe) foot.target.y = c.ground;
    foot.pitch = 0;
    if (c.moving && p <= stance) {
      // Heel-to-toe roll: the heel strike settles flat, then the heel rises towards toe-off.
      const roll = ease((p - stance * 0.55) / (stance * 0.45)),
        strike = (1 - ease(p / c.strikeWindow)) * (c.style?.softSteps ? 1 - this.drag(c, foot) : 1);
      foot.pitch = heelStrike * strike - heelOff * roll;
      this.footFrame.setFromAxisAngle(this.up, foot.yaw);
      if (roll > 0) {
        // The ankle sits above and behind the toe contact; rotate it about the toe.
        const theta = heelOff * roll;
        this.delta
          .set(
            -toe * Math.cos(theta) + soleDepth * Math.sin(theta) + toe,
            toe * Math.sin(theta) + soleDepth * Math.cos(theta) - soleDepth,
            0,
          )
          .applyQuaternion(this.footFrame);
        foot.target.add(this.delta);
      } else if (strike > 0) foot.target.add(this.strikeDelta(c, heelStrike * strike, this.delta).applyQuaternion(this.footFrame));
    }
  }
  /** Pelvis: the highest height that keeps every supporting leg on a softly bent knee,
   * lower through mid-stance so the body does not vault over the short legs, and
   * already descending as a swing foot reaches for its heel strike. */
  private settlePelvis(c: FrameState): void {
    const { s, dt, style, moving, weight } = c,
      rig = this.rig;
    const locked = this.feet.filter(f => f.locked);
    this.pelvisLimits(c);
    let height = c.height;
    if (!locked.length && this.pelvisHeight !== undefined) {
      // Flight (running): hold the pelvis on its arc with a slight rise; the reaching foot brings it down for heel strike.
      // A pelvis dropped by an out-of-reach plant recovers fast; a healthy flight only rises slowly.
      height = Math.min(height, this.origin.y + this.pelvisHeight + (this.pelvisHeight < 0.6 * s ? 4 : 0.2) * dt);
    }
    // No foot to stand on and no pelvis yet (a crowd figure whose footwork starts mid-run with both feet in swing):
    // keep the clip's hip height. Infinity here made the filter Infinity - Infinity = NaN, and the NaN pelvis then
    // stuck, so the figure drew no pixels while the sim kept it biting.
    if (height === Infinity)
      height =
        this.pelvisHeight === undefined ? this.joint.setFromMatrixPosition(rig.hip.matrixWorld).y : this.origin.y + this.pelvisHeight;
    // Settle down quickly (heel strike), rise smoothly.
    const start = style?.pelvisHeight === undefined ? height : this.origin.y + style.pelvisHeight,
      current = this.pelvisHeight === undefined ? start : this.origin.y + this.pelvisHeight;
    const filtered =
      style?.pelvisHeight === undefined
        ? current + (height - current) * (1 - Math.exp(-dt / (height < current ? 0.03 : 0.05)))
        : // An authored height still meets the leg limits, which jump when a foot steps: ease over about eight frames.
          current +
          (Math.max(c.minimumHeight, c.kneeHeight, Math.min(c.maximumHeight, this.origin.y + style.pelvisHeight)) - current) *
            (1 - Math.exp(-dt / 0.055));
    height = style?.pelvisHeight === undefined ? Math.max(c.minimumHeight, Math.min(c.maximumHeight, filtered)) : filtered;
    if (style?.pelvisHeight === undefined && c.kneeHeight > height) {
      // Straightening the knees after a step takes a few frames; at once, the whole body popped up.
      const rise =
        this.pelvisHeight === undefined ? Infinity : Math.max(0.5 * s * dt, (c.kneeHeight - current) * (1 - Math.exp(-dt / 0.055)));
      height = Math.max(height, Math.min(c.kneeHeight, current + rise));
    }
    this.pelvisHeight = height - this.origin.y;
    this.joint.setFromMatrixPosition(rig.hip.matrixWorld);
    const parentScale = rig.hip.parent!.getWorldScale(this.delta).y;
    rig.hip.position.y += ((height - this.joint.y) / parentScale) * weight;
    // Standing steps shift the weight over the supporting foot.
    const shiftTarget = !moving && locked.length === 1 ? locked[0].side * 0.028 : 0;
    this.shift += (shiftTarget - this.shift) * (1 - Math.exp(-dt / 0.09));
    rig.hip.position.z -= ((this.shift * s) / parentScale) * weight;
    updateWorldTranslation(rig.hip);
  }
  /** The pelvis target (`height`) and its bounds from every leg's reach. */
  private pelvisLimits(c: FrameState): void {
    const { s, run, moving, stance } = c,
      rig = this.rig;
    c.height = Infinity;
    c.minimumHeight = c.kneeHeight = -Infinity;
    c.maximumHeight = Infinity;
    for (const foot of this.feet) {
      // Unequal thigh/shin lengths also impose an inner reach limit. A low
      // pelvis can put a swing target inside that sphere: IK folds fully back
      // and the travelling toe scrapes the floor instead of reaching its arc.
      this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld);
      const a = this.delta.setFromMatrixPosition(foot.ik.middle.matrixWorld).distanceTo(this.joint);
      const b = this.neutral.setFromMatrixPosition(foot.ik.end.matrixWorld).distanceTo(this.delta);
      const innerReach = Math.sqrt(Math.max(0, a * a + b * b + 2 * a * b * Math.cos(150 * DEG)));
      const tx = foot.target.x - this.joint.x,
        tz = foot.target.z - this.joint.z;
      const hipOffset = this.joint.y - this.landing.setFromMatrixPosition(rig.hip.matrixWorld).y;
      c.minimumHeight = Math.max(
        c.minimumHeight,
        foot.target.y + (foot.swing ? 0.02 * s : 0) + Math.sqrt(Math.max(0, innerReach * innerReach - tx * tx - tz * tz)) - hipOffset,
      );
      const reaching = !foot.locked && foot.swing ? ease((foot.swing.u - 0.4) / 0.45) : 0;
      if (!foot.locked && reaching <= 0) continue;
      this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld);
      // A swing foot is judged at its landing point (the body-space swing path overshoots before heel strike).
      const point = foot.locked ? foot.target : this.gaitPlant(c, foot, 0, this.landing);
      const dx = point.x - this.joint.x,
        dz = point.z - this.joint.z,
        offset = this.joint.y - this.delta.setFromMatrixPosition(rig.hip.matrixWorld).y;
      const compression =
        moving && foot.locked && foot.phase >= 0 && foot.phase <= stance ? Math.sin((Math.PI * foot.phase) / stance) ** 2 : 0;
      const supportKnee = (foot.locked ? 14 + 15 * run + (16 + 10 * run) * compression : 22) * DEG;
      // A foot beyond the leg's horizontal reach (a plant left behind by a sprint) must not pull the pelvis to the floor: cap its pull at a deep crouch.
      const reachable = this.legLength(c, foot, supportKnee),
        horizontalSq = Math.min(dx * dx + dz * dz, (reachable * 0.75) ** 2);
      const desired = foot.target.y + Math.sqrt(Math.max(0.001, reachable ** 2 - horizontalSq)) - offset;
      if (foot.locked) {
        c.height = Math.min(c.height, desired);
        if (!moving)
          c.kneeHeight = Math.max(
            c.kneeHeight,
            foot.target.y +
              Math.sqrt(Math.max(0.001, this.legLength(c, foot, (c.style?.widen ? 105 : 50) * DEG) ** 2 - dx * dx - dz * dz)) -
              offset,
          );
        c.maximumHeight = Math.min(
          c.maximumHeight,
          foot.target.y + Math.sqrt(Math.max(0.001, this.legLength(c, foot, (14 + 10 * run) * DEG) ** 2 - dx * dx - dz * dz)) - offset,
        );
      } else c.height = Math.min(c.height, desired + (1 - reaching) * 0.12);
    }
  }
  /** Swing feet get their height from the knee profile; every leg is then solved by IK. */
  private solveLegs(c: FrameState): void {
    for (const foot of this.feet) {
      if (!foot.locked && foot.swing) this.swingHeight(c, foot, foot.swing);
      this.footFrame.setFromAxisAngle(this.up, foot.yaw).multiply(this.footPitch.setFromAxisAngle(this.lateralAxis, foot.pitch));
      // Knee between the body heading and the foot's own direction.
      this.pole.set(1, 0, 0).applyQuaternion(this.footFrame);
      this.pole.y = 0;
      this.pole.add(this.bodyForward);
      if (c.style?.kneeOut)
        this.pole.addScaledVector(this.delta.set(0, 0, Math.sign(foot.rest.z)).applyQuaternion(this.frame), 2 * c.style.kneeOut);
      this.pole.normalize();
      // Every contact height is the left ankle's.
      this.joint.copy(foot.target).y += foot.rise * c.s;
      foot.ik.solve(this.joint, this.pole, this.footFrame, c.weight, true);
    }
  }
  /** Swing height follows a knee profile (release flex -> peak -> the landing flex the
   * geometry needs), so the knee never races through the straight-leg singularity. */
  private swingHeight(c: FrameState, foot: Foot, swing: Swing): void {
    const { s, run, speed, style } = c,
      u = swing.u;
    this.joint.setFromMatrixPosition(foot.ik.upper.matrixWorld);
    const dx = foot.target.x - this.joint.x,
      dz = foot.target.z - this.joint.z,
      floor = c.ground + swing.dip;
    const landing = this.kneeOf(c, foot, Math.hypot(dx, dz, this.joint.y - floor));
    // Guaranteed clearance through the swing, on top of the readable knee arc.
    // Slow steps (turning on the spot, first/last steps) lift fast and a little higher: the shoe must clear the floor band before it travels.
    const slow = style?.maxSwing ? 0 : Math.max(0, Math.min(1, (0.5 - speed) / 0.3));
    const dragged = swing.gait ? this.drag(c, foot) : 0;
    // A dragged foot scrapes just above the ground (toes down), lifting off and touching down quickly.
    const lift = dragged
      ? Math.max(0.016, (0.025 + 0.02 * run) * (1 - 0.8 * dragged) * s) * Math.min(1, u / 0.04, (1 - u) / 0.06)
      : Math.max(style?.maxSwing ? (swing.gait ? 0.022 : 0.04) : 0, (swing.gait ? 0.025 + 0.02 * run + 0.012 * slow : 0.035) * s) *
        Math.min(1, u / (0.1 - 0.06 * slow), (1 - u) / (!style?.maxSwing || swing.gait ? 0.12 : style.softSteps ? 0.3 : 0.05));
    const clearance = Math.max((style?.minLift ?? 0) * (style?.softSteps ? Math.min(1, (1 - u) / 0.3) : 1), lift);
    const needed = this.kneeOf(c, foot, Math.hypot(dx, dz, this.joint.y - floor - clearance));
    const peak = Math.max(this.peakKnee(c, swing.gait, foot), swing.knee0);
    const profile = swing.knee0 + (peak - swing.knee0) * ease(u / 0.35);
    // The leg must still span the horizontal distance with the foot no higher than ~14 cm: a trailing
    // foot at a running toe-off folds less rather than kicking up to a hard height cap.
    const horizontalNow = Math.hypot(dx, dz),
      ceiling = this.kneeOf(c, foot, Math.hypot(horizontalNow, Math.max(0.1 * s, this.joint.y - floor - (style?.highStep ?? 0.14 * s))));
    const flex = u < 0.5 ? profile : profile + (landing - profile) * ease((u - 0.5) / 0.5);
    const knee = Math.max(needed, 14 * DEG, Math.min(Math.max(needed, ceiling), flex));
    const length = this.legLength(c, foot, knee);
    foot.target.y = Math.max(floor + clearance, this.joint.y - Math.sqrt(Math.max(0, length * length - dx * dx - dz * dz)));
    if (swing.landingHeight !== undefined) foot.target.y = Math.min(foot.target.y, floor + swing.landingHeight * ease(1 - u));
    // Crowds: a foot the leg cannot reach trails low (the reach clamp below) instead of kicking up towards the hip.
    if (style?.maxSwing)
      foot.target.y = Math.min(
        foot.target.y,
        floor + Math.max(clearance, (style.maxLift ?? style.highStep ?? 0.15 * s) * (style.widen ? Math.sin(Math.PI * u) : 1)),
      );
    // and peels off the ground over a few frames: a short crowd swing otherwise lifts the shoe 8-12 cm in one.
    if (style?.maxSwing) {
      swing.lifted = Math.min(
        foot.target.y,
        Math.max(swing.gait ? floor + clearance : floor, (swing.lifted ?? swing.from.y) + (swing.gait ? 2.2 : 1.2) * s * c.dt),
      );
      foot.target.y = swing.lifted;
    }
    // Out of reach (fast toe-off at a run): the foot trails closer under the body at this height,
    // folding the shin, instead of being pulled up the leg line (which snapped the knee when it let go).
    const dy = foot.target.y - this.joint.y,
      limit = this.legLength(c, foot, 14 * DEG),
      horizontal = Math.hypot(dx, dz);
    const allowed = Math.sqrt(Math.max(0, limit * limit - dy * dy));
    if (horizontal > allowed) {
      foot.target.x = this.joint.x + (dx * allowed) / horizontal;
      foot.target.z = this.joint.z + (dz * allowed) / horizontal;
    }
  }
  /** Blending in or out (crowd footwork admission, ~0.12 s): the pelvis has moved `weight` of the way to the solved
   * height but the partially slerped legs fold less than that, so the soles dipped 2-3 cm under the floor (QA: infected
   * feet under the floor). Lift the pelvis by whatever a heel or toe is below the ground. Crowds (maxSwing) always:
   * their instance frame can drop under feet locked in world space (a hit pop), dipping the soles up to 5 cm. */
  private liftSunkSoles(c: FrameState): void {
    const { style, heel, toe, soleDepth, ground } = c,
      rig = this.rig;
    if (!((c.weight < 1 || style?.maxSwing) && style?.pelvisHeight === undefined)) return;
    let deficit = 0;
    for (const foot of this.feet) {
      const end = foot.ik.end;
      this.joint.setFromMatrixPosition(end.matrixWorld);
      end.getWorldQuaternion(this.footFrame);
      for (const x of [-heel, toe]) {
        const y = this.joint.y + this.delta.set(x, -soleDepth - foot.rise * c.s, 0).applyQuaternion(this.footFrame).y;
        deficit = Math.max(deficit, ground - soleDepth - y);
      }
    }
    if (deficit > 1e-4) {
      rig.hip.position.y += deficit / rig.hip.parent!.getWorldScale(this.delta).y;
      updateWorldTranslation(rig.hip);
    }
  }
}
