import { Vector3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { storyShot } from '../../sim/missions/story';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';
import { feetOffset, playerSteers, type View } from '../View';
import { clearEye, eyeHeight } from './eyeClearance';
import {
  behindFraming,
  eyesFov,
  freeReach,
  passingReach,
  lookDirection,
  portraitWiden,
  type Carrier,
  type HeroPose,
  type PerspectiveMode,
} from './heroPose';
import { Reticle } from './Reticle';

const nextMode: Record<PerspectiveMode, PerspectiveMode> = { game: 'behind', behind: 'eyes', eyes: 'game' };
const glideSeconds = 0.4;
const pitchLimits = { behind: [-0.5, 0.95], eyes: [-0.82, 1.01] } as const;
const restPitch = 0.1;
/** Metres from her eyes inside which her own body would fill the picture. */
const bodyClearance = 0.75;
const eyeSwitch = 0.35;
/** A ride turns the picture with it once the mouse has rested this long. */
const rideIdleSeconds = 1.2;
/** How far ahead a shot along the middle of the picture converges when that ray does not meet the ground. */
const aimReach = [2.5, 14] as const;
const up = new Vector3(0, 1, 0);
const pose = (): HeroPose => ({ position: new Vector3(), forward: new Vector3(1, 0, 0), fov: eyesFov });

/** The two extra cameras of the player: from behind and through her eyes. Only the display lens moves: the follow rig that the
 * simulation reads (`View.simCamera`) keeps its pose, and a level or death lens always goes first. */
export class HeroCamera {
  heading = 0;
  pitch = restPitch;
  private mode: PerspectiveMode = 'game';
  private manual = false;
  private suspended = false;
  private idle = 0;
  /** 0..1 of the glide from `from` (offset from her feet) to the pose of the current mode. */
  private glide = 1;
  private readonly from = pose();
  private readonly wanted = pose();
  private readonly shown = pose();
  private readonly feet = new Vector3();
  private readonly eye = new Vector3();
  private readonly pivot = new Vector3();
  private lookDown = 0;
  private readonly dodge = new Vector3();
  private readonly side = new Vector3();
  private readonly target = new Vector3();
  private readonly aim = { x: 0, z: 0 };
  private reach = 0;
  private lift = 0;
  private tuck = 0;
  private readonly raised = new Vector3();
  private readonly reticle = typeof document === 'undefined' ? undefined : new Reticle();
  private readonly lens = { position: this.shown.position, target: this.target, frame: () => this.shown.fov };
  private readonly cycle = (): void => {
    const { perspective, ownEyes } = this.view;
    perspective?.choose(ownEyes ? (perspective.mode === 'behind' ? 'eyes' : 'behind') : nextMode[perspective.mode]);
  };
  constructor(
    private readonly world: SimWorld,
    private readonly view: View,
  ) {}
  turn(right: number, down: number): void {
    if (right || down) {
      this.manual = true;
      this.idle = 0;
    }
    this.heading += right;
    const [low, high] = pitchLimits[this.mode === 'eyes' ? 'eyes' : 'behind'];
    this.pitch = Math.min(high, Math.max(low, this.pitch + down));
  }
  /** Where the middle of the picture meets the ground, so shots and throws from her body land under the cross. */
  aimPoint(): { x: number; z: number } {
    const { position, forward } = this.shown;
    const drop = position.y - this.feet.y;
    const along = forward.y < -0.01 ? drop / -forward.y : Infinity;
    const flat = Math.max(1e-3, Math.hypot(forward.x, forward.z));
    const ahead = (this.feet.x - position.x) * (forward.x / flat) + (this.feet.z - position.z) * (forward.z / flat);
    const reach = ahead + Math.min(aimReach[1], Math.max(aimReach[0], along * flat - ahead));
    this.aim.x = position.x + (forward.x / flat) * reach;
    this.aim.z = position.z + (forward.z / flat) * reach;
    return this.aim;
  }
  /** Once per rig step, before the follow update. `focus` is the ride or her own body centre. */
  advance(player: EntitySnapshot, focus: { x: number; y: number; z: number }, seconds: number, scenery?: DistrictOcclusion, passenger?: EntitySnapshot): void {
    const { view, world } = this;
    if (view.filmShot || view.filmFallback) {
      this.release();
      view.heroLevel = !view.filmFallback;
      return;
    }
    const foreign = !!view.playLens && view.playLens !== this.lens;
    view.cycleCamera = view.perspective && !foreign ? this.cycle : undefined;
    if (!view.perspective || foreign || view.spot || view.inspectionPose) {
      this.mode = 'game';
      this.release();
      return;
    }
    const scripted = !!storyShot(world)?.camera || player.survivor?.diedAt != null;
    // A checkpoint can respawn inside a different building. A fly-through
    // from the previous roof to the new room would cross its ceiling.
    if (view.streetPreview && (scripted || view.streetCutaway || world.systems.missions?.state.phase === 'result')) {
      this.suspended = true;
      this.mode = 'game';
      this.release();
      return;
    }
    const chosen = view.ownEyes && view.perspective.mode === 'game' ? 'eyes' : view.perspective.mode;
    this.select(scripted ? 'game' : chosen, player, focus);
    if (this.suspended) {
      this.suspended = false;
      this.glide = 1;
      this.reach = Infinity;
    }
    if (this.mode === 'game' && this.glide >= 1) {
      this.release();
      return;
    }
    const ride = view.streetPreview ? passenger : undefined;
    const carrier = this.follow(player, focus, seconds, ride);
    if (ride) {
      this.heading = -ride.transform.yaw;
      // Do not fly through the roof to switch between cab and chase.
      this.glide = 1;
    }
    if (this.mode === 'game') this.gamePose();
    else if (this.mode === 'eyes' && (carrier !== 'car' || view.streetPreview)) this.eyesPose(carrier, player, seconds, scenery);
    else this.behindPose(carrier, seconds, scenery);
    this.blend(seconds);
    if (view.streetPreview && scenery && carrier === 'foot' && (this.lift > 0.01 || this.glide < 1)) {
      // The two legs of a raised boom can both clear a projecting roof
      // while the diagonal to the player still crosses it.
      const centre = this.eye.copy(this.feet).addScaledVector(up, eyeHeight);
      if (scenery.occludesSegment(centre, this.shown.position)) {
        this.glide = 1;
        if (this.mode === 'game') return this.release();
        this.shown.position.copy(centre);
        clearEye(world, this.shown.position);
        lookDirection(this.heading, this.pitch, this.shown.forward);
        this.shown.fov = this.wanted.fov;
      }
    }
    this.present(carrier);
  }
  private select(mode: PerspectiveMode, player: EntitySnapshot, focus: { x: number; y: number; z: number }): void {
    if (mode === this.mode) return;
    const camera = this.view.camera;
    this.from.position.copy(camera.position).sub(this.feet.set(focus.x, focus.y - feetOffset, focus.z));
    camera.getWorldDirection(this.from.forward);
    this.from.fov = camera.fov;
    this.glide = 0;
    this.reach = this.lift = this.tuck = 0;
    if (this.mode === 'game') {
      this.heading = -player.transform.yaw;
      this.pitch = restPitch;
      // Holding a side key must not feed the shoulder offset in the aim point
      // back into the next frame's walking direction.
      this.manual = this.view.streetPreview;
    }
    if (this.view.streetPreview && mode === 'eyes' && this.pitch === restPitch) this.pitch = 0.26;
    this.mode = mode;
    this.turn(0, 0);
  }
  /** Her feet with stairs smoothed, and the direction of a ride or of a bot, which never moves the mouse. */
  private follow(player: EntitySnapshot, focus: { x: number; y: number; z: number }, seconds: number, ride?: EntitySnapshot): Carrier {
    const { active, bicycle } = this.world.systems.vehicles ?? {};
    const car = active != null ? this.world.entities.get(active) : ride;
    const carrier: Carrier = car || player.hidden ? 'car' : bicycle?.riding ? 'bicycle' : 'foot';
    const floor = focus.y - feetOffset;
    const height =
      this.glide === 0 || Math.abs(floor - this.feet.y) > 1.5 ? floor : this.feet.y + (floor - this.feet.y) * (1 - Math.exp(-14 * seconds));
    this.feet.set(focus.x, height, focus.z);
    const course = -(car ?? player).transform.yaw;
    this.idle += seconds;
    if (!this.manual) this.heading = course;
    else if (carrier !== 'foot' && playerSteers(this.world.systems.vehicles) && this.idle > rideIdleSeconds) {
      const off = Math.atan2(Math.sin(course - this.heading), Math.cos(course - this.heading));
      this.heading += off * (1 - Math.exp(-3 * seconds));
    }
    return carrier;
  }
  private gamePose(): void {
    const { simCamera } = this.view;
    this.wanted.position.copy(simCamera.position);
    simCamera.getWorldDirection(this.wanted.forward);
    this.wanted.fov = simCamera.fov;
  }
  private eyesPose(carrier: Carrier, player: EntitySnapshot, seconds: number, scenery?: DistrictOcclusion): void {
    const preview = this.view.streetPreview;
    const riding = carrier === 'bicycle';
    const load = preview && (riding || player.survivor?.carrying);
    const tilt = load ? (riding ? 0.32 : 0.18) : 0;
    this.lookDown += (tilt - this.lookDown) * (1 - Math.exp(-9 * seconds));
    const height = preview ? eyeHeight + (riding ? -0.265 : -0.07) : eyeHeight;
    const eye = this.wanted.position.copy(this.feet).addScaledVector(up, height);
    clearEye(this.world, eye);
    lookDirection(this.heading, Math.min(pitchLimits.eyes[1], this.pitch + this.lookDown), this.wanted.forward);
    if (preview && carrier === 'foot') {
      // The capsule can stop beside a post or another face with the
      // near plane almost touching it. Make space along the same sightline.
      const forward = this.side.set(Math.cos(this.heading), 0, Math.sin(this.heading));
      const room = 0.45;
      const trim = this.view.streetTrim;
      const gap = Math.min(freeReach(this.world, scenery, eye, forward, room, trim), passingReach(this.world, eye, forward, room));
      if (gap < room) {
        const back = forward.negate();
        const retreat = Math.min(freeReach(this.world, scenery, eye, back, room - gap, trim), passingReach(this.world, eye, back, room - gap));
        eye.addScaledVector(back, retreat);
      }
    }
    this.wanted.fov = eyesFov + (preview ? this.lookDown * 50 : 0) + portraitWiden(this.view.camera.aspect) + (this.view.playerZoom - 1) * 24;
  }
  private behindPose(carrier: Carrier, seconds: number, scenery?: DistrictOcclusion): void {
    const framing = behindFraming[carrier];
    const trim = this.view.streetPreview ? this.view.streetTrim : undefined;
    const high = this.view.streetPreview && carrier === 'car';
    const { position, forward } = this.wanted;
    lookDirection(this.heading, high ? 0.28 : this.pitch, forward);
    this.pivot.copy(this.feet).addScaledVector(up, high ? 3.4 : framing.up);
    this.side.set(-Math.sin(this.heading), 0, Math.cos(this.heading));
    this.pivot.addScaledVector(this.side, freeReach(this.world, scenery, this.pivot, this.side, framing.side, trim));
    position.copy(forward).negate();
    const indoors = this.view.streetPreview && this.view.streetRoom > 0 && carrier === 'foot';
    const liftOverFence = !indoors && this.view.streetPreview && carrier === 'foot';
    const wanted = indoors ? this.view.streetRoom : Math.max(liftOverFence ? 2.3 : 0, framing.back * this.view.playerZoom);
    let limit = wanted;
    if (this.view.streetPreview) {
      limit = passingReach(this.world, this.pivot, position, wanted, this.side);
      this.dodge.lerp(this.side, 1 - Math.exp(-9 * seconds));
      const distance = this.dodge.length();
      if (distance > 0.01) {
        this.side.copy(this.dodge).normalize();
        this.pivot.addScaledVector(this.side, freeReach(this.world, scenery, this.pivot, this.side, distance, trim));
        limit = passingReach(this.world, this.pivot, position, wanted);
      }
    }
    const probe = liftOverFence ? limit + 0.35 : limit;
    const distance = freeReach(this.world, scenery, this.pivot, position, probe, trim);
    let free = Math.min(distance, limit), rise = 0;
    if (liftOverFence) {
      // Rise as a fence comes up behind the shoulder. Test the vertical
      // leg too, so a low ceiling still wins. Keep looking at the same
      // stretch of street while the boom settles back after the fence.
      const need = Math.min(1, Math.max(0, (probe - distance) / 1.35));
      const height = 1.75 * need;
      this.lift += (height - this.lift) * (1 - Math.exp(-(height > this.lift ? 14 : 5) * seconds));
      if (this.lift > 0.01) {
        this.lift = freeReach(this.world, scenery, this.pivot, up, this.lift, trim);
        // Tuck over the shoulder at the foot of a fence. A horizontal
        // boom can clear the top while the sight line still crosses it.
        this.raised.copy(this.pivot).addScaledVector(up, this.lift);
        const tight = Math.min(1, Math.max(0, (0.6 - distance) / 0.3));
        this.tuck += (tight - this.tuck) * (1 - Math.exp(-14 * seconds));
        const tuck = this.tuck * Math.min(1, this.lift / 1.5);
        const raisedLimit = limit - Math.max(0, limit - 0.35) * tuck;
        const clearance = freeReach(this.world, scenery, this.raised, position, raisedLimit, trim);
        // A full-height wall leaves no extra space above. Keep the
        // horizontal view instead of staring straight down at her shoes.
        if (clearance >= free && (clearance > free || free >= 1.2)) {
          this.pivot.copy(this.raised);
          free = clearance;
          rise = this.lift;
        }
      }
    } else this.lift = this.tuck = 0;
    // In at once, so a wall is never between; out again slowly, so a row of posts does not pump the picture.
    this.reach = free < this.reach || this.glide === 0 ? free : this.reach + (free - this.reach) * (1 - Math.exp(-5 * seconds));
    position.multiplyScalar(this.reach).add(this.pivot);
    if ((liftOverFence || indoors) && !rise && this.reach < 0.9) {
      // If the shoulder itself is pinned between two walls, withdraw
      // the lateral offset too. The player's centre is the walkable line.
      const centre = this.eye.copy(this.feet).addScaledVector(up, framing.up);
      position.lerp(centre, 1 - this.reach / 0.9);
      clearEye(this.world, position);
    }
    if (rise) {
      // The boom can still be extending. Aim from its actual position.
      const offset = this.side.set(-Math.sin(this.heading), 0, Math.cos(this.heading));
      forward.multiplyScalar(0.08 + this.reach).addScaledVector(up, -rise)
        .addScaledVector(offset, -0.4 * this.tuck).normalize();
    }
    const ground = this.world.systems.districts?.groundHeight(position.x, position.z) ?? 0;
    position.y = Math.max(position.y, ground + 0.25);
    this.wanted.fov = framing.fov + portraitWiden(this.view.camera.aspect);
  }
  private blend(seconds: number): void {
    const { from, wanted, shown } = this;
    this.glide = Math.min(1, this.glide + seconds / glideSeconds);
    const t = this.glide * this.glide * (3 - 2 * this.glide);
    shown.position.copy(from.position).add(this.feet).lerp(wanted.position, t);
    shown.forward.copy(from.forward).lerp(wanted.forward, t).normalize();
    shown.fov = from.fov + (wanted.fov - from.fov) * t;
  }
  private present(carrier: Carrier): void {
    const { view, shown } = this;
    const fromEye = shown.position.distanceTo(this.eye.copy(this.feet).addScaledVector(up, eyeHeight));
    const eyes =
      (carrier === 'foot' || view.streetPreview) &&
      this.mode === 'eyes' &&
      (fromEye < eyeSwitch || (view.streetPreview && this.glide === 1));
    this.target.copy(shown.position).add(shown.forward);
    const phase = this.world.systems.missions?.state.phase;
    view.playLens = this.lens;
    view.eye = eyes ? this : undefined;
    view.behind = eyes || this.mode === 'game' ? undefined : this;
    view.heroLevel = true;
    view.hideBody = eyes ? phase !== undefined && phase !== 'playing' : fromEye < (view.streetPreview && carrier === 'foot' ? 1.19 : bodyClearance);
    this.reticle?.show(this.mode !== 'game');
  }
  private release(): void {
    const { view } = this;
    this.glide = 1;
    if (view.playLens === this.lens) view.playLens = undefined;
    if (view.eye === this) view.eye = undefined;
    view.behind = undefined;
    view.heroLevel = view.hideBody = false;
    this.reticle?.show(false);
  }
}
