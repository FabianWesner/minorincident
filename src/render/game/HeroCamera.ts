import { Vector3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { storyShot } from '../../sim/missions/story';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';
import { feetOffset, playerSteers, type View } from '../View';
import { viewProbes } from '../../presentation/ViewQa';
import { freeWayBack } from './wayBack';
import { ClearEye, clearEye, eyeHeight } from './eyeClearance';
import { HeadRoom } from './headRoom';
import { WallShake } from './wallShake';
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
import { Boom, clearOf, frameFeet, keepInPicture } from './Boom';
import { aboveLength, abovePitch, OverHeads } from './overHeads';
import { Reticle } from './Reticle';
import { fallCover } from './DeathCamera';
import { FallShot } from './fallShot';
import { gunPitch, overGun } from './gunSight';

const nextMode: Record<PerspectiveMode, PerspectiveMode> = { game: 'behind', behind: 'eyes', eyes: 'game' };
const glideSeconds = 0.4;
/** The lens gives way to a person at this rate, m/s. */
const passingSpeed = 7;
/** From the chase of a vehicle down behind her back, or the other way. */
const changeSeconds = 0.9;
const pitchLimits = { behind: [-0.5, 0.95], eyes: [-0.82, 1.01] } as const;
const restPitch = 0.1;
/** A film of a ride is over some pictures before she is seen to rise from her seat. */
const riseSeconds = 0.15;
/** Metres from her eyes inside which her own body would fill the picture. */
const bodyClearance = 0.75;
const eyeSwitch = 0.35;
const flankRoom = 1.1;
/** A ride turns the picture with it once the mouse has rested this long. */
const rideIdleSeconds = 1.2;
/** Behind her the lens swings after a sideways step at up to this rate, as soon as a finger on the glass has rested. */
const followRadPerSecond = 1.7;
const followIdleSeconds = 0.6;
/** A turn on the spot brings the lens round behind her in this time: she runs towards it for half of that at most. */
const roundSeconds = 0.55;
/** Radians on the way round, to the left and to the right, where the lens looks for room. */
const roundLooks = [0.7, 1.4, 2.1, 2.8] as const;
/** How far she can turn her head from the way a vehicle goes that somebody else drives. */
const seatTurn = 2.4;
/** How far ahead a shot along the middle of the picture converges when that ray does not meet the ground. */
const aimReach = [2.5, 14] as const;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const up = new Vector3(0, 1, 0);
const pose = (): HeroPose => ({ position: new Vector3(), forward: new Vector3(1, 0, 0), fov: eyesFov });

/** The two extra cameras of the player: from behind and through her eyes. Only the display lens moves: the follow rig that the
 * simulation reads (`View.simCamera`) keeps its pose, and a level or death lens always goes first. */
export class HeroCamera {
  vehicles?: Pick<import('../VehicleView').VehicleView, 'clearLens' | 'inside'>;
  heading = 0;
  pitch = restPitch;
  /** 0..1: the lens looks over a group of people from above. */
  above = 0;
  private mode: PerspectiveMode = 'game';
  private manual = false;
  private suspended = false;
  private down = 0;
  /** A film showed the ride from outside. Until her feet are on the ground it stays there: seconds for her to rise. */
  private aboard = 0;
  scenery?: DistrictOcclusion;
  /** What is left of a turn on the spot, how much it was, and how much of its time has gone, 0..1. */
  private round = 0;
  private turned = 0;
  private gone = 1;
  /** The way of the vehicle she sits in, last time. */
  private seat: number | undefined;
  private idle = 0;
  /** 0..1 of the glide from `from` (offset from her feet) to the pose of the current mode. */
  private glide = 1;
  private glideTime = glideSeconds;
  /** What she was carried by, last time. */
  private carrier?: Carrier;
  private readonly from = pose();
  private readonly wanted = pose();
  private readonly shown = pose();
  private readonly feet = new Vector3();
  private readonly eye = new Vector3();
  private readonly pivot = new Vector3();
  private lookDown = 0;
  private readonly dodge = new Vector3();
  private readonly probe = new Vector3();
  private readonly side = new Vector3();
  private readonly target = new Vector3();
  private readonly aim = { x: 0, z: 0 };
  private reach = 0;
  private readonly boom = new Boom();
  private readonly clear = new ClearEye();
  private readonly shake = new WallShake();
  private readonly heads = new HeadRoom();
  private readonly over = new OverHeads();
  private readonly fall = new FallShot();
  levels: readonly Pick<import('../levelView').LevelView, 'object'>[] = [];
  private cover?: ReturnType<typeof fallCover>;
  private readonly reticle = typeof document === 'undefined' ? undefined : new Reticle();
  private readonly lens = { position: this.shown.position, target: this.target, frame: () => this.shown.fov };
  /** This step went to another place at once: no picture may lie between the two. */
  cut = false;
  private readonly cycle = (): void => {
    const { perspective } = this.view;
    perspective?.choose(nextMode[perspective.mode]);
  };
  constructor(
    readonly world: SimWorld,
    private readonly view: View,
  ) {
    view.freeWayBack = (from, to, turn) => freeWayBack(this, from, to, turn);
  }
  turn(right: number, down: number): void {
    if (right || down) {
      this.manual = true;
      this.idle = 0;
    }
    this.heading += right;
    const [low, high] = pitchLimits[this.mode === 'eyes' ? 'eyes' : 'behind'];
    this.pitch = Math.min(high, Math.max(low, this.pitch + down));
  }
  get course(): number {
    return this.heading + this.round;
  }
  /** In a seat: how far she has turned her head from where the seat faces. */
  get glance() {
    return this.mode === 'eyes' && this.seat !== undefined ? { turn: wrap(this.heading - this.seat), down: this.pitch - restPitch } : undefined;
  }
  /** Her way changes at once and stays; the lens comes after her on the side with more room. */
  turnBack(): void {
    const left = wrap(this.round + Math.PI),
      other = left - Math.sign(left) * 2 * Math.PI;
    this.round = this.turned = Math.abs(Math.abs(left) - Math.PI) < 0.2 && this.roomRound(Math.sign(other)) > this.roomRound(Math.sign(left)) ? other : left;
    this.gone = 0;
  }
  /** Metres free for the lens on its way round her. */
  private roomRound(side: number): number {
    const from = this.eye.copy(this.feet).addScaledVector(up, eyeHeight);
    let room = 0;
    for (const by of roundLooks)
      room += freeReach(this.world, this.scenery, from, lookDirection(this.heading + side * by, restPitch, this.probe).negate(), behindFraming.foot.back, this.view.streetTrim);
    return room;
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
    this.cut = false;
    this.scenery = scenery;
    if (view.filmShot || view.filmFallback) {
      this.release();
      view.heroLevel = !view.filmFallback;
      // After the film she is simply there again: no flight down from the view above.
      this.suspended = true;
      this.aboard = passenger || player.hidden ? riseSeconds : 0;
      return;
    }
    const foreign = !!view.playLens && view.playLens !== this.lens;
    view.cycleCamera = view.perspective && (!foreign || view.rideEyes) ? this.cycle : undefined;
    if (!view.perspective || foreign || view.spot || view.inspectionPose) {
      // Between the wheel and the outside nothing flies through the roof.
      if (view.rideEyes) {
        this.cut = !this.suspended;
        this.suspended = true;
      }
      this.mode = 'game';
      this.release();
      return;
    }
    const retry = this.fall.active;
    if (this.falls(player, focus, seconds, scenery, !!passenger)) return;
    const scripted = !!storyShot(world)?.camera || player.survivor?.diedAt != null;
    // A checkpoint can respawn inside a different building. A fly-through
    // from the previous roof to the new room would cross its ceiling.
    if (view.streetPreview && (scripted || view.streetCutaway || world.systems.missions?.state.phase === 'result')) {
      this.suspended = true;
      this.mode = 'game';
      this.release();
      return;
    }
    let chosen = view.perspective.mode;
    const landing = this.stepsDown(seconds, !!passenger);
    // The lens cannot come out of the cab with her: it looks on from outside, then it is in her eyes beyond the door.
    if (landing && chosen === 'eyes') chosen = 'behind';
    // The overhead lens is outside a low room. Interpolating from it can
    // show the unlit back of the ceiling before the room has a cutoff.
    // The way back up would pass through the roof as well.
    const entering = (this.mode === 'game') !== (chosen === 'game') && view.streetPreview && view.streetRoom > 0;
    this.select(scripted ? 'game' : chosen, player, focus);
    if (retry && this.mode !== 'game' && !passenger) this.faceOpenGround();
    if (this.suspended || entering || this.landed) {
      this.cut = true;
      this.suspended = false;
      this.glide = 1;
      this.reach = Infinity;
    }
    if (this.mode === 'game' && this.glide >= 1) {
      this.release();
      return;
    }
    // The film was the ride: now the lens is at her back at once, not first at the back of the vehicle.
    const ride = view.streetPreview && !(landing && !player.hidden) ? passenger : undefined;
    const carrier = this.follow(player, focus, seconds, ride);
    const knock = player.survivor?.knockdown;
    // Drop quickly with her, then ease up over the last second of the get-up.
    const progress = view.streetPreview && carrier === 'foot' && knock
      ? Math.max(0, Math.min(1, (world.tick - knock.started) / 18, (knock.until - world.tick) / 60))
      : 0;
    this.down = progress * progress * (3 - 2 * progress);
    this.seated(ride);
    this.change(carrier);
    if (landing && this.cut && carrier === 'foot') {
      // The exterior shot can swing round the truck without turning the passenger's head.
      this.exitHeading = view.perspective.mode === 'eyes' ? this.heading : undefined;
      this.pastCar();
    }
    if (this.landed && carrier === 'foot') this.lookAlongDoor();
    if (!landing) this.exitHeading = undefined;
    if (ride) {
      // Do not fly through the roof to switch between cab and chase.
      this.glide = 1;
    }
    if (this.mode === 'game') this.gamePose();
    else if (this.mode === 'eyes' && (carrier !== 'car' || view.streetPreview)) this.eyesPose(carrier, player, seconds, scenery);
    else this.behindPose(carrier, seconds, scenery);
    this.blend(seconds);
    if (view.streetPreview && scenery && carrier === 'foot' && this.glide < 1) {
      // The flight between two places can cross a projecting roof.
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
  /** A rescue checkpoint can face a closed door. Look along the street once on return, leaving subsequent turns alone. */
  private faceOpenGround(): void {
    const from = this.eye.copy(this.feet).addScaledVector(up, eyeHeight);
    const room = (turn: number) =>
      freeReach(this.world, this.scenery, from, lookDirection(this.heading + turn, 0, this.probe), 3, this.view.streetTrim);
    if (room(0) >= 1.5) return;
    for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
      if (room(turn) < 2) continue;
      this.heading += turn;
      break;
    }
  }
  /** She dies on foot: the camera stays the one that was chosen until she is up again, and then stands at her new place at once. */
  private falls(player: EntitySnapshot, focus: { x: number; y: number; z: number }, seconds: number, scenery?: DistrictOcclusion, aboard = false): boolean {
    const { view, world, fall, shown } = this,
      phase = world.systems.missions?.state.phase;
    const lies = player.survivor?.diedAt != null && view.streetPreview && !view.streetCutaway && phase !== 'result' && !storyShot(world)?.camera;
    if (!lies || (!fall.active && (this.mode === 'game' || aboard || player.hidden))) {
      if (fall.active) {
        this.cover = undefined;
        this.suspended = true;
        this.mode = 'game';
        this.release();
      }
      return (fall.active = false);
    }
    this.feet.set(focus.x, focus.y - feetOffset, focus.z);
    if (!fall.active) {
      this.cover = fallCover(this.levels, scenery, this.feet);
      const roof = this.cover.occludesSegment(this.eye.copy(this.feet).addScaledVector(up, 1.35), this.probe.copy(this.feet).addScaledVector(up, 4));
      fall.begin(world, this.cover, shown, this.feet, this.heading, view.streetRoom > 0 || roof, view.streetTrim);
      // The fall can bring the lens closer than the depth offset used above a crowd.
      this.above = 0;
      this.mode = 'behind';
      this.glide = 1;
    }
    fall.step(world, this.cover, shown, this.feet, behindFraming.foot.fov + portraitWiden(view.camera.aspect), seconds, view.streetTrim);
    this.present('foot');
    // So close to her she has no body, as before her own eyes. Hidden altogether a fallen figure would not come back.
    if (view.hideBody) {
      view.eye = this;
      view.behind = undefined;
      view.hideBody = false;
    }
    return true;
  }
  private landed = false;
  private exitHeading?: number;
  /** After the film of a ride, until she stands on the ground. */
  private stepsDown(seconds: number, passenger: boolean): boolean {
    const before = this.aboard > 0;
    if (before) this.aboard = passenger || viewProbes.figures?.leaving?.() ? riseSeconds : Math.max(0, this.aboard - seconds);
    this.landed = before && this.aboard === 0 && this.view.perspective?.mode === 'eyes';
    return this.aboard > 0;
  }
  /** She gets in or out: the lens behind her swings over instead of jumping. */
  private change(carrier: Carrier): void {
    const { from, shown, feet } = this, before = this.carrier;
    this.carrier = carrier;
    if (!before || before === carrier || !this.view.streetPreview || this.mode !== 'behind' || this.glide === 0) return;
    from.position.copy(shown.position).sub(feet);
    if (from.position.lengthSq() > 15 * 15) return;
    from.forward.copy(shown.forward);
    from.fov = shown.fov;
    this.glide = 1e-3;
    this.glideTime = changeSeconds;
    this.boom.reset();
    if (before === 'car' && carrier === 'foot') this.pastCar();
  }
  /** With the car she got out of at her back the lens would see nothing but its roof: it comes round to look along it. */
  private pastCar(): void {
    const { entities, systems } = this.world,
      car = entities.get(systems.vehicles?.transition?.carId ?? -1);
    if (!car) return;
    const x = car.transform.x - this.feet.x,
      z = car.transform.z - this.feet.z;
    if (-(Math.cos(this.heading) * x + Math.sin(this.heading) * z) < 0.35 * Math.hypot(x, z)) return;
    const along = wrap(-car.transform.yaw - this.heading);
    this.round = this.turned = Math.abs(along) < Math.PI / 2 ? along : wrap(along + Math.PI);
    this.gone = 0;
  }
  /** On the cut back into Eyes, keep a free glance, but look along the cab if facing into its side. */
  private lookAlongDoor(): void {
    const exit = this.world.systems.vehicles?.transition;
    if (exit?.kind !== 'exit') return;
    const car = this.world.entities.get(exit.carId);
    if (this.exitHeading !== undefined) this.heading = this.exitHeading;
    if (car && exit.side * Math.sin(this.heading + car.transform.yaw) < -0.35) {
      this.heading = -car.transform.yaw;
    }
  }
  /** The lens turns with a vehicle that somebody else drives. Through her eyes she looks around from there. */
  private seated(ride?: EntitySnapshot): void {
    const course = ride && -ride.transform.yaw;
    if (course !== undefined) {
      if (this.seat === undefined) this.pitch = restPitch;
      const turned = this.mode === 'eyes' && this.seat !== undefined ? wrap(this.heading - this.seat) : 0;
      this.heading = course + Math.min(seatTurn, Math.max(-seatTurn, turned));
    }
    this.seat = course;
  }
  private select(mode: PerspectiveMode, player: EntitySnapshot, focus: { x: number; y: number; z: number }): void {
    if (mode === this.mode) return;
    const camera = this.view.camera;
    this.from.position.copy(camera.position).sub(this.feet.set(focus.x, focus.y - feetOffset, focus.z));
    camera.getWorldDirection(this.from.forward);
    this.from.fov = camera.fov;
    this.glide = 0;
    this.glideTime = glideSeconds;
    this.reach = 0;
    this.boom.reset();
    this.round = 0;
    if (mode === 'behind') this.pitch = restPitch;
    if (this.mode === 'game') {
      this.heading = -player.transform.yaw;
      this.pitch = restPitch;
      // Holding a side key must not feed the shoulder offset in the aim point
      // back into the next frame's walking direction.
      this.manual = this.view.streetPreview;
    }
    if (this.view.streetPreview && mode === 'eyes' && this.pitch === restPitch && this.seat === undefined) this.pitch = 0.26;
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
    const still = this.view.streetPreview && carrier === 'foot';
    if (still) this.shake.place(focus, seconds, this.glide === 0, this.feet).setY(height);
    else this.feet.set(focus.x, height, focus.z);
    const course = -(car ?? player).transform.yaw;
    this.idle += seconds;
    if (this.mode === 'behind' && carrier !== 'car') this.swing(carrier === 'bicycle' ? course : undefined, seconds);
    else if (!this.manual) this.heading = course;
    else if (carrier !== 'foot' && playerSteers(this.world.systems.vehicles) && this.idle > rideIdleSeconds) {
      const off = Math.atan2(Math.sin(course - this.heading), Math.cos(course - this.heading));
      this.heading += off * (1 - Math.exp(-3 * seconds));
    }
    return carrier;
  }
  /** Behind her: round with a turn on the spot, and after her way when it leads to one side. */
  private swing(course: number | undefined, seconds: number): void {
    if (this.round) {
      this.gone = Math.min(1, this.gone + seconds / roundSeconds);
      const left = this.turned * (1 - this.gone * this.gone * (3 - 2 * this.gone));
      this.heading += this.round - left;
      this.round = left;
      return;
    }
    if (this.idle < followIdleSeconds) return;
    this.pitch += (restPitch - this.pitch) * (1 - Math.exp(-2 * seconds));
    const move = this.world.inputFrame?.move;
    if (!move || Math.hypot(move.x, move.z) < 0.1) return;
    // Running towards the lens (a thumb pulled down) leaves it where it is, a step to the side turns it most.
    this.heading += Math.sin((course ?? Math.atan2(move.z, move.x)) - this.heading) * followRadPerSecond * seconds;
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
    // A rider looks at the road; the load on the rack and the bar are at the lower edge.
    const tilt = load ? (riding ? 0.1 : 0.18) : 0;
    this.lookDown += (tilt - this.lookDown) * (1 - Math.exp(-9 * seconds));
    const height = preview ? eyeHeight - 0.07 - this.down * 0.72 : eyeHeight;
    if (preview && this.world.systems.mountedGun?.mounted) this.pitch = Math.min(gunPitch[1], Math.max(gunPitch[0], this.pitch));
    const eye = this.wanted.position.copy(this.feet).addScaledVector(up, height);
    if (preview) this.clear.place(this.world, eye, seconds, this.glide === 0);
    else clearEye(this.world, eye);
    lookDirection(this.heading, Math.min(pitchLimits.eyes[1], this.pitch + this.lookDown), this.wanted.forward);
    const gun = preview ? this.world.systems.mountedGun : null;
    if (gun?.mounted) overGun(gun, eye, this.wanted.forward);
    else if (preview && carrier === 'foot') {
      // The capsule can stop beside a post or another face with the
      // near plane almost touching it. Make space along the same sightline.
      const forward = this.side.set(Math.cos(this.heading), 0, Math.sin(this.heading));
      const room = 0.45,
        trim = this.view.streetTrim;
      const gap = Math.min(freeReach(this.world, scenery, eye, forward, room, trim), passingReach(this.world, eye, forward, room));
      // The flank of a zebra or a gorilla fills the whole picture at arm's length.
      const flank = passingReach(this.world, eye, forward, flankRoom, undefined, true);
      const need = Math.max(room - gap, flankRoom - flank);
      if (need > 0) {
        const back = forward.negate();
        const retreat = Math.min(freeReach(this.world, scenery, eye, back, need, trim), passingReach(this.world, eye, back, need));
        eye.addScaledVector(back, retreat);
      }
      this.heads.place(this.world, eye, forward.set(-Math.cos(this.heading), 0, -Math.sin(this.heading)), seconds, this.glide === 0);
    }
    this.wanted.fov = eyesFov + (preview ? this.lookDown * (riding ? 70 : 50) : 0) + portraitWiden(this.view.camera.aspect) + (this.view.playerZoom - 1) * 24;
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
    const indoors = this.view.streetPreview && this.view.streetRoom > 0 && carrier === 'foot';
    const round = this.view.streetPreview && carrier !== 'car';
    const near = indoors ? this.view.streetRoom : Math.max(round && carrier === 'foot' ? 2.3 : 0, framing.back * this.view.playerZoom);
    const above = this.above = round && !indoors && carrier === 'foot'
      ? this.over.update(this.world, this.feet, this.heading, seconds, this.glide === 0, () =>
          freeReach(this.world, scenery, this.pivot, lookDirection(this.heading, abovePitch, this.eye).negate(), aboveLength, trim) > 0.8 * aboveLength)
      : 0;
    const wanted = near + Math.max(0, aboveLength - near) * above;
    if (round) {
      const free = (way: Vector3) => freeReach(this.world, scenery, this.pivot, way, Math.min(wanted, 2.5) + (indoors ? 0 : 0.75), trim);
      this.boom.roof = indoors;
      this.boom.above = above;
      this.boom.direction(this.heading, this.pitch + Math.max(0, abovePitch - this.pitch) * above, wanted, seconds, this.glide === 0, free, position);
    } else {
      this.boom.reset();
      position.copy(forward).negate();
    }
    let limit = wanted;
    if (this.view.streetPreview) {
      // Nobody but a big animal reaches up to the lens above a group.
      const passing = (sideways?: Vector3) => {
        const low = passingReach(this.world, this.pivot, position, wanted, sideways);
        return above > 0 ? low + (passingReach(this.world, this.pivot, position, wanted, undefined, true) - low) * above : low;
      };
      limit = passing(this.side);
      this.side.multiplyScalar(1 - above);
      this.dodge.lerp(this.side, 1 - Math.exp(-9 * seconds));
      const distance = this.dodge.length();
      if (distance > 0.01) {
        this.side.copy(this.dodge).normalize();
        this.pivot.addScaledVector(this.side, freeReach(this.world, scenery, this.pivot, this.side, distance, trim));
        limit = passing();
      }
    }
    // In a corner without any room the lens stands in the hedge or the wall rather than on her head.
    const least = round ? Math.min(clearOf(this.side.copy(this.feet).addScaledVector(up, eyeHeight), this.pivot, position), wanted) : 0;
    // Somebody who walks in between pushes the lens on, quickly but on a way one can follow.
    if (this.reach < Infinity) limit = Math.max(limit, Math.min(wanted, this.reach - passingSpeed * seconds));
    const free = Math.max(least, Math.min(limit, freeReach(this.world, scenery, this.pivot, position, limit, trim)));
    // In at once, so a wall is never between; out again slowly, so a row of posts does not pump the picture.
    // Where the way from her shoulder swings past her head it has to be longer at once, or the lens would stand in her.
    this.reach = Math.max(least, free < this.reach || this.glide === 0 ? free : this.reach + (free - this.reach) * (1 - Math.exp(-5 * seconds)));
    this.eye.copy(this.pivot).addScaledVector(forward, this.boom.ahead());
    position.multiplyScalar(this.reach).add(this.pivot);
    if (round && carrier === 'foot') this.vehicles?.clearLens(this.feet, position);
    const ground = this.world.systems.districts?.groundHeight(position.x, position.z) ?? 0;
    position.y = Math.max(position.y, ground + 0.25);
    this.wanted.fov = framing.fov + portraitWiden(this.view.camera.aspect);
    if (round) {
      keepInPicture(forward.copy(this.eye).sub(position).normalize(), this.side.copy(this.feet).sub(position));
      if (carrier === 'foot') frameFeet(forward, this.side, this.pitch, this.wanted.fov);
      // The usual target is several metres ahead. Look at her on the ground without moving the boom through cover.
      if (this.down) forward.lerp(this.side.addScaledVector(up, 0.25).normalize(), this.down).normalize();
    }
  }
  private blend(seconds: number): void {
    const { from, wanted, shown } = this;
    this.glide = Math.min(1, this.glide + seconds / this.glideTime);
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
    const right = (this.feet.z - shown.position.z) * shown.forward.x - (this.feet.x - shown.position.x) * shown.forward.z;
    if (eyes || Math.abs(right) > 0.1) view.talkLeft = eyes || right > 0;
    const phase = this.world.systems.missions?.state.phase;
    view.playLens = this.lens;
    view.eye = eyes ? this : undefined;
    view.behind = eyes || this.mode === 'game' ? undefined : this;
    view.freeCursor = this.mode === 'behind' && carrier !== 'car';
    view.heroLevel = true;
    view.hideBody = eyes ? phase !== undefined && phase !== 'playing' : fromEye < (view.streetPreview && carrier === 'foot' ? 1.19 : bodyClearance);
    this.reticle?.show(this.mode === 'eyes');
  }
  private release(): void {
    const { view } = this;
    this.glide = 1;
    this.carrier = undefined;
    if (view.playLens === this.lens) view.playLens = undefined;
    if (view.eye === this) view.eye = undefined;
    view.behind = undefined;
    view.freeCursor = false;
    view.heroLevel = view.hideBody = false;
    this.reticle?.show(false);
  }
}
