import { getUpS, humanKnockdown } from '../../data/motionTimings';
import { ticks } from '../../core/maths';
import { swingStyles, supportStrike } from './combat/Melee';
import type { JointOffsets } from './combat/JointOffsets';
import {
  AdditiveAnimationBlendMode,
  AnimationMixer,
  AnimationClip,
  LoopOnce,
  LoopRepeat,
  Quaternion,
  Vector3,
  type AnimationAction,
  type Object3D,
} from 'three';
import { fieldMove, loadedArm } from './motion/gearPoses';
import { Grasp } from './motion/grasp';
import { CourierExpression } from './motion/expressions';
import { CourierLocomotion } from './CourierLocomotion';
import { ease, movementClip } from './motion/pose';
import { ShoeContacts } from './footSupport';
import type { StreetHeight } from '../GroundField';
import { courierGait, travel } from './motion/travel';
import { strikes, upperBody } from './motion/strike';
import { reactions } from './motion/impact';
import { shots } from './motion/ranged';
import { meleeChains, plantedStrike } from '../../data/meleeCombos';
import { actionTicks, survivor, type AnimationState, type SurvivorState } from '../../data/survivor';
import { crawlPalms } from './crawlPalms';
import { authoredClips, isAnimalDeath, retargetClip, skinClips, skinGait, settleGroundPose, strides } from './clips';
import type { CharacterRig } from './rig';
import { CourierGroundContacts } from './CourierGroundContacts';
import { chainNodes, courierBones, type CourierBones } from './CourierRig';

type PresentedPose = import('../levelView').StagedCourier['pose'];
const attackMotions = { ...strikes, ...shots };
const survivorMotions = { ...travel, ...reactions, ...attackMotions };
// A skipped rack scene can release the motor long before the hand reaches the bat.
function movingGesture({ animation, animationTick }: PresentedPose, time: number) {
  switch (animation) {
    case 'rack-grab':
    case 'receive':
    case 'hand-over':
    case 'interact':
    case 'equip':
    case 'hurt': {
      const duration = animation === 'hurt' ? survivor.hurtTicks : actionTicks[animation];
      return Math.max(0, Math.min(1, (time - animationTick) / duration));
    }
  }
}

const locoStates = new Set(['idle', 'walk', 'run', 'start', 'stop', 'turn-left', 'turn-right']);
/** Rider state from the bicycle (crank angle in radians, steer −1..1). */
export interface RidePose {
  pedal: number;
  steer: number;
}
/** Authored glTF actions, 140 ms crossfades, speed-matched strides and upper-body layers.
 * The explicit sim clock supports paused stepping and visual hit-stop. */
export class KeyframeAnimator {
  lastContact = -1;
  strikePoint?: { x: number; y: number; z: number };
  combatOffsets?: JointOffsets;
  readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private base: AnimationAction | undefined;
  private overlay: AnimationAction | undefined;
  private attackTick = -1;
  private readonly expression?: CourierExpression;
  private readonly grasp?: Grasp;
  eyeOpening = 1;
  private actionTick = -1;
  private lastTime = 0;
  private waiting = 0;
  /** Presentation clock of the last evaluation (s). */
  get time(): number {
    return this.waiting || this.lastTime;
  }
  private phase = 0;
  /** Story stride phase in [0,1) for the animation-capture tool (read-only). */
  get phaseValue(): number {
    return this.locomotion.phase;
  }
  private readonly travel = { x: 0, z: 0 };
  private secondary = 0;
  private secondaryVelocity = 0;
  private readonly backpack: Object3D | undefined;
  private readonly backpackRest: number;
  private carryWeight = 0;
  private contactWeight = 1;
  private mode = '';
  private lunge = 0;
  private readonly scaleScratch = new Vector3();
  private readonly carryPose: [Object3D, Quaternion][] = [];
  state: AnimationState = 'idle';
  clip = 'idle';
  evaluations = 0;
  missingClips = 0;
  /** `clipSource` overrides library clips by name (skin pilot: retargeted Mesh2Motion locomotion). */
  private readonly strides: Record<string, number>;
  private readonly skin: boolean;
  private riding = false;
  private rideChangedAt = -1;
  rideWeight = 0;
  private readonly shoes?: ShoeContacts;
  private readonly locomotion: CourierLocomotion;
  private readonly supportLoad: ReturnType<typeof loadedArm>;
  private readonly ground: CourierGroundContacts | undefined;
  /** World foot plants for the existing rendered-pose diagnostics. */
  footContacts() {
    return this.ground
      ? [0, 1].map(i => {
          const c = this.ground!.contact(i);
          return { target: c.target.toArray(), anchor: c.anchor.toArray(), locked: c.locked, yaw: c.yaw, pitch: c.pitch };
        })
      : [];
  }
  /** Skeleton v2 chain/helpers (fitted courier skins only). */
  readonly bones: CourierBones | undefined;
  private readonly sampledPose: { node: Object3D; position: Vector3; rotation: Quaternion }[] = [];
  /** Bind pose of every rig/chain node, the fail-safe for a non-finite mixer result. */
  private readonly restPose: { node: Object3D; position: Vector3; rotation: Quaternion }[] = [];
  private static warnedNonFinite = false;
  /** One non-finite sample (a NaN clip track) was kept by the sampled-pose restore and the foot contacts, so the
   * courier stayed invisible and her muzzle NaN for the rest of the level. Fall back to the bind pose for that frame. */
  private guardFinitePose(): void {
    let sum = 0;
    for (const node of [
      this.rig.hip,
      this.rig.torso,
      this.rig.legL,
      this.rig.legR,
      this.rig.shinL,
      this.rig.shinR,
      this.rig.armR,
      this.rig.foreArmR,
    ]) {
      const p = node.position,
        q = node.quaternion;
      sum += p.x + p.y + p.z + q.x + q.y + q.z + q.w;
    }
    if (Number.isFinite(sum)) return;
    if (!KeyframeAnimator.warnedNonFinite) {
      KeyframeAnimator.warnedNonFinite = true;
      console.warn(`[KeyframeAnimator] non-finite pose after clip '${this.clip}'; reset to the bind pose`);
    }
    for (const p of this.restPose) {
      p.node.position.copy(p.position);
      p.node.quaternion.copy(p.rotation);
    }
    this.ground?.reset();
  }
  constructor(
    private readonly rig: CharacterRig,
    clipSource?: typeof skinClips,
    private readonly model: Object3D = rig.root,
  ) {
    this.skin = clipSource === skinClips;
    this.bones = this.skin ? courierBones(rig.root) : undefined;
    for (const node of new Set([...Object.values(rig), ...(this.bones ? chainNodes(this.bones) : [])]))
      this.restPose.push({ node, position: node.position.clone(), rotation: node.quaternion.clone() });
    if (this.skin)
      for (const node of [...Object.values(rig), ...(this.bones ? chainNodes(this.bones) : [])])
        this.sampledPose.push({ node, position: node.position.clone(), rotation: node.quaternion.clone() });
    if (this.skin) this.ground = new CourierGroundContacts(rig);
    this.strides =
      clipSource === skinClips ? { ...strides, ...Object.fromEntries(Object.entries(skinGait).map(([k, g]) => [k, g.stride])) } : strides;
    this.supportLoad = loadedArm(rig);
    this.locomotion = new CourierLocomotion(rig.root, this.actions, this.strides, this.ground);
    this.mixer = new AnimationMixer(rig.root);
    this.backpack = rig.root.getObjectByName('backpackSocket');
    this.backpackRest = this.backpack?.rotation.z ?? 0;
    if (this.skin) this.shoes = new ShoeContacts(rig, model);
    if (rig.root.getObjectByName('thumbR')) this.grasp = new Grasp(rig.root);
    if (rig.root.getObjectByName('mouth')) this.expression = new CourierExpression(rig.root);
    const library = new Set([...authoredClips.keys(), ...Object.keys(survivorMotions)]);
    for (const name of library) {
      if (name.startsWith('corgi-') || name === 'infected-flight' || isAnimalDeath(name)) continue;
      const field = rig.root.userData.fieldVariant;
      const source = survivorMotions[name];
      const motion = field && source ? fieldMove(name, source, field === 'male') : source;
      const duration = authoredClips.get(name)?.duration ?? (name.startsWith('shoot-') ? 0.22 : 0.54);
      const base = motion ? movementClip(rig.root, name, duration, motion) : retargetClip(rig.root, name, false, clipSource);
      this.actions.set(name, this.mixer.clipAction(base));
      if (attackMotions[name]) {
        // An empty action shares the exact strike clock. Its joint targets
        // override the sampled running arms after the locomotion blend.
        this.actions.set(name + ':upper', this.mixer.clipAction(new AnimationClip(name + ':upper', duration, [])));
      } else if (/^(unarmed-|fists-|bat-|crowbar-|machete-|swing|shoot|throw)/.test(name)) {
        const clip = retargetClip(rig.root, name, true, clipSource);
        clip.blendMode = AdditiveAnimationBlendMode;
        this.actions.set(`${name}:upper`, this.mixer.clipAction(clip));
      }
    }
    const carry = this.actions.get('carry')!.getClip();
    for (const node of ['armL', 'armR', 'foreArmL', 'foreArmR', 'handL', 'handR'] as const) {
      const track = carry.tracks.find(t => t.name === `${node}.quaternion`);
      if (track) this.carryPose.push([rig[node], new Quaternion().fromArray(track.values, 0)]);
    }
  }
  private play(name: string, loop = true): AnimationAction {
    const action = this.actions.get(name);
    if (!action) {
      this.missingClips++;
      throw new Error(`Missing character clip ${name}`);
    }
    action
      .reset()
      .setEffectiveWeight(1)
      .setEffectiveTimeScale(1)
      .setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.play();
    return action;
  }
  update(
    pose: PresentedPose,
    tick: number,
    alpha = 1,
    turn = 0,
    ride?: RidePose,
    strafe = false,
    street?: StreetHeight,
    firstPerson = false,
  ): void {
    const time = (tick + alpha - 1) / 60;
    const wait = pose.greeting?.release === 1 ? pose.greeting.seconds : 0;
    const dt = Math.max(0, wait ? wait - this.waiting : time - this.lastTime);
    this.waiting = wait;
    this.lastTime = time;
    if (dt === 0 && this.evaluations > 0) return;
    this.state = pose.animation;
    const speed = this.locomotion.measureSpeed(pose, dt);
    let name = this.locomotion.select(speed, time, turn, this.clip);
    const moving = this.locomotion.isMoving;
    const combat = pose.attack;
    // Bat roundhouse (00 §6.2): the forehand held at full extension while the body turns a full circle (GameView spin).
    const roundhouse = combat?.style === 'roundhouse' && ['swing', 'kick', 'shoot', 'throw'].includes(pose.animation);
    // The trigger arm is solved after the saddle and grips. A standing
    // shooting clip here would also pull the steering shoulder off the bar.
    const ridingShot = ride && pose.animation === 'shoot';
    const strike = ridingShot ? undefined : this.strikeClip(pose, combat, roundhouse);
    const upper = strike && moving && pose.animation !== 'kick' && !plantedStrike(combat);
    const gesture = moving && !ride && !pose.scriptedClip ? movingGesture(pose, tick + alpha - 1) : undefined;
    if (ridingShot) name = 'ride';
    else if (strike && !upper) name = strike;
    else if (gesture === undefined && !strike && !['idle', 'walk', 'run'].includes(pose.animation)) name = pose.animation;
    // E19 courier: seated pedalling while riding (mount/dismount play as actions).
    else if (ride) name = 'ride';
    if (this.skin && this.updateRide(ride, time, strike, pose)) name = this.riding ? 'mount' : 'dismount';
    // Locomotion is a speed blend-space (idle / walk / run weighted by a
    // smoothed ground speed, all on one stride-matched phase), never discrete clip restarts; start/stop/turn
    // pops are gone. Other actions fade over it.
    if (pose.scriptedClip) name = pose.scriptedClip;
    const shield = !strike && !ride && pose.shieldPhase !== undefined;
    const grabbing = name === 'rack-grab';
    if (shield && !moving) name = 'shield';
    const proneGetUp = name === 'get-up-prone';
    const loco = locoStates.has(name),
      fade =
        shield || grabbing
          ? 0.056
          : strike
            ? Math.min(0.05, (Math.max(1, (combat?.activeAt ?? tick + 4) - (combat?.started ?? tick)) / 60) * 0.55)
            : name === 'hurt' || name === 'knockdown' || name === 'get-up' || proneGetUp
              ? 0.055
              : 0.2;
    this.switchBaseAction(pose, name, loco, fade, strike, upper, proneGetUp);
    const { groundStride, groundRun, clip, move, run, weight } = this.locomotion.blend(speed, dt, time, loco, turn, fade);
    if (clip) this.clip = clip;
    if (grabbing || name === 'shield') this.presentGesture(pose, tick + alpha - 1);
    if (name === 'ride' && this.base && ride) {
      // Pedalling follows the bike's crank; no stride accumulation while seated.
      this.base.time = ((((ride.pedal / (Math.PI * 2)) % 1) + 1) % 1) * this.base.getClip().duration;
      this.base.setEffectiveTimeScale(0);
    }
    if (upper && strike && (!this.overlay || this.attackTick !== pose.animationTick)) {
      this.overlay?.fadeOut(0.12);
      this.overlay = this.play(`${strike}:upper`, false).fadeIn(0.05);
    } else if (!upper && this.overlay) {
      this.overlay.fadeOut(0.12);
      this.overlay = undefined;
    }
    this.warpStrike(strike, upper, combat, roundhouse, tick, alpha);
    this.attackTick = strike ? pose.animationTick : -1;
    // Restore every mixer input before sampling: Three skips unchanged bindings,
    // while our contacts, carry and bicycle layers modify those same nodes.
    for (const p of this.sampledPose) {
      p.node.position.copy(p.position);
      p.node.quaternion.copy(p.rotation);
    }
    if (this.base && (name === 'knockdown' || name === 'get-up') && pose.knockdown)
      this.knockdownPhase(this.base, name, pose.knockdown, tick, alpha);
    this.mixer.update(dt);
    this.guardFinitePose();
    for (const p of this.sampledPose) {
      p.position.copy(p.node.position);
      p.rotation.copy(p.node.quaternion);
    }
    const carryingItem = !!this.grasp?.occupied && loco && !pose.carrying && !pose.greeting && !shield && !strike && !ride;
    this.supportLoad(carryingItem, dt, this.locomotion.phase, move, run, weight);
    this.presentUpperBody(pose, shield, moving, strike, upper, gesture);
    this.locomotion.momentum(
      this.rig.torso,
      this.rig.head,
      speed,
      turn,
      dt,
      this.skin && loco && !ride && !strike && !strafe && !shield && !pose.carrying,
    );
    if (!ride) this.combatOffsets?.apply(this.rig);
    const plantedAction = !ride && (name === 'hurt' || (!!strike && !/kick|knee|spinning/.test(strike)));
    if (this.skin && this.lunge > 0 && !upper) {
      const scale = (this.rig.hip.parent ?? this.rig.root).getWorldScale(this.scaleScratch).y || 1;
      this.rig.hip.position.x += (0.09 / scale) * this.lunge * this.lunge * (3 - 2 * this.lunge);
    }
    if (!firstPerson && this.ground)
      this.updateContacts(this.ground, loco || plantedAction || shield, ride, groundStride, groundRun, speed, dt, strafe);
    // Parcel carry: arms hold the box over any lower-body motion, eased in/out over 150 ms.
    const holding = !!pose.carrying && !strike && pose.animation !== 'hand-over' && name !== 'ride';
    this.carryWeight = Math.max(0, Math.min(1, this.carryWeight + ((holding ? 1 : -1) * dt) / 0.15));
    if (this.carryWeight > 0) for (const [node, target] of this.carryPose) node.quaternion.slerp(target, this.carryWeight);
    if (!this.skin && this.lunge > 0 && !upper) {
      const scale = (this.rig.hip.parent ?? this.rig.root).getWorldScale(this.scaleScratch).y || 1;
      const offset = (0.14 / scale) * this.lunge * this.lunge * (3 - 2 * this.lunge);
      this.rig.hip.position.x += offset;
    }
    if (!firstPerson) {
      if (proneGetUp) this.ground?.groundProneRise();
      else if (!ride && strike && /kick|knee|spinning/.test(strike)) this.ground?.groundPose();
    }
    for (const node of Object.values(this.rig)) node.quaternion.normalize();
    if (!firstPerson) this.finishGroundPose(pose, name, ride ? undefined : street);
    if (strike && combat && !ride && this.skin && !roundhouse)
      supportStrike(this.rig, combat, tick + alpha - 1, this.lastContact >= combat.started ? this.strikePoint : undefined);
    if (!this.bones) this.swingBackpack(dt);
    const gestureName = shield ? 'shield' : gesture !== undefined ? pose.animation : (strike ?? name);
    this.finishGesture(pose, gestureName, dt, !!strike, holding, strafe && loco, !!upper, gesture);
    this.evaluations++;
  }
  /** During the transfer the saddle and pedals move the hips and feet
   * after the mixer. Check the blended pose before the last toe lifts. */
  plantRider(street: StreetHeight) {
    this.shoes?.update(street);
  }

  private finishGroundPose(pose: SurvivorState, name: string, street?: StreetHeight) {
    if (this.skin && (pose.scriptedClip === 'crawl' || name === 'get-up-prone')) {
      settleGroundPose(this.model);
      if (name === 'crawl') crawlPalms(this.model);
    } else if (['die', 'knockdown', 'get-up'].includes(name)) settleGroundPose(this.model, true);
    else if (pose.animation === 'die' || pose.animation === 'knockdown') settleGroundPose(this.rig.root);
    else if (street && this.rideWeight === 0) this.shoes?.update(street, locoStates.has(name) ? this.ground : undefined);
  }
  private finishGesture(
    pose: PresentedPose,
    name: string,
    dt: number,
    striking: boolean,
    holding: boolean,
    aiming: boolean,
    upper: boolean,
    gesture?: number,
  ): void {
    if (this.expression) {
      const action = upper ? this.overlay : this.base;
      const phase = pose.shieldPhase ?? gesture ?? (action ? action.time / action.getClip().duration : this.locomotion.phase);
      this.grasp?.pose(name, phase, dt, striking, holding, pose.greeting);
      this.eyeOpening = this.expression.apply(name, phase, this.time, dt, striking, aiming);
    }
  }
  private presentUpperBody(
    pose: PresentedPose,
    shield: boolean,
    moving: boolean,
    strike: string | undefined,
    upper: string | boolean | undefined,
    gesture?: number,
  ): void {
    if (pose.greeting) pose.greeting.courier(this.rig.root);
    else if (shield && moving) upperBody(this.rig.root, reactions.shield, pose.shieldPhase!);
    else if (gesture !== undefined) upperBody(this.rig.root, reactions[pose.animation], gesture);
    else if (strike && upper && this.overlay && attackMotions[strike])
      upperBody(this.rig.root, attackMotions[strike], this.overlay.time / this.overlay.getClip().duration);
  }
  /** A hit can interrupt the pickup. Resume on the story clock so the
   * hand doesn't reach a second time after flinching. */
  private presentGesture(pose: SurvivorState & { shieldPhase?: number }, time: number) {
    if (!this.base) return;
    const phase = pose.shieldPhase ?? (time - pose.animationTick) / actionTicks['rack-grab'];
    this.base.time = Math.max(0, Math.min(0.999, phase)) * this.base.getClip().duration;
    this.base.setEffectiveTimeScale(0);
  }
  /** Non-locomotion clips restart on a new action/strike/hurt; locomotion hands over to the blend space. */
  private switchBaseAction(
    pose: SurvivorState,
    name: string,
    loco: boolean,
    fade: number,
    strike: string | undefined,
    upper: boolean | string | undefined,
    proneGetUp: boolean,
  ): void {
    if (
      !loco &&
      (this.mode !== name ||
        (strike && !upper && this.attackTick !== pose.animationTick) ||
        (name === 'hurt' && this.actionTick !== pose.animationTick) ||
        !this.base)
    ) {
      this.base?.fadeOut(fade);
      this.base = this.play(
        name,
        name !== 'get-up' && !proneGetUp && (!!pose.scriptedClip || !!this.strides[name] || name === 'idle'),
      ).fadeIn(fade);
      if (name === 'get-up' && pose.knockdown)
        this.base.setEffectiveTimeScale(this.base.getClip().duration / Math.max(1 / 60, (pose.knockdown.until - pose.animationTick) / 60));
      this.mode = name;
      this.clip = name;
      this.actionTick = pose.animationTick;
    } else if (loco && this.mode !== 'loco') {
      this.base?.fadeOut(0.2);
      this.base = undefined;
      this.mode = 'loco';
    }
  }
  /** The strike clip for an attack animation (unarmed chain, kicks, weapon combos, the roundhouse). */
  private strikeClip(pose: SurvivorState, combat: SurvivorState['attack'], roundhouse: boolean): string | undefined {
    let strike: string | undefined;
    if (['swing', 'kick', 'shoot', 'throw'].includes(pose.animation)) {
      const weapon = combat?.actionId.replace('weapon.', '') ?? 'swing';
      const variant = pose.animation + '-' + weapon;
      if (weapon === 'fire-axe' && !roundhouse && combat) return 'axe-' + meleeChains[combat.actionId][combat.combo];
      if (attackMotions[variant] && !roundhouse) return variant;
      const combo = combat?.combo ?? 0,
        unarmed = `unarmed-${meleeChains['weapon.fists'][combo] ?? 'jab'}`;
      strike = roundhouse
        ? this.actions.has(`${weapon}-1`)
          ? `${weapon}-1`
          : 'bat-1'
        : weapon === 'fists'
          ? this.actions.has(unarmed)
            ? unarmed
            : `fists-${(combo % 3) + 1}`
          : pose.animation === 'kick'
            ? combo === 1
              ? 'spin-kick'
              : 'kick'
            : ['bat', 'crowbar', 'machete'].includes(weapon)
              ? `${weapon}-${combo + 1}`
              : pose.animation;
    }
    return strike;
  }
  /** Bike mount/dismount blend; true while the transition clip should play. */
  private updateRide(ride: RidePose | undefined, time: number, strike: string | undefined, pose: SurvivorState): boolean {
    if (!!ride !== this.riding) {
      this.riding = !!ride;
      this.rideChangedAt = time;
    }
    const progress = ease(0, 0.4, time - this.rideChangedAt);
    this.rideWeight = this.riding ? progress : this.rideChangedAt < 0 ? 0 : 1 - progress;
    return this.rideChangedAt >= 0 && time - this.rideChangedAt < 0.4 && !strike && pose.animation !== 'die' && pose.animation !== 'hurt';
  }
  // Authored contact sits at 20 % of every strike clip: warp anticipation onto the
  // sim windup and follow-through onto recovery, so the hit lands on the damage tick.
  private warpStrike(
    strike: string | undefined,
    upper: boolean | string | undefined,
    combat: SurvivorState['attack'],
    roundhouse: boolean,
    tick: number,
    alpha: number,
  ): void {
    const struck = strike && combat ? (upper ? this.overlay : this.base) : undefined;
    if (struck && combat) {
      // Render time trails the sim by one tick (alpha interpolation); land contact on the frame that
      // shows the damage tick, so the hit-stop freezes the contact pose rather than the coil.
      const u = tick + alpha - 1 - combat.started,
        a = Math.max(1, combat.activeAt - combat.started - 1),
        e = Math.max(a + 1, combat.endsAt - combat.started - 1);
      const r = Math.max(a + 1, combat.recoveryAt - combat.started - 1);
      // Roundhouse: coil to contact over the windup, hold the bat out through the spin, follow through in recovery.
      // A connected axe checks at the cut, then wrenches free during recovery.
      const lodged = swingStyles[combat.actionId] === 'chop' && strike === 'axe-split' && this.lastContact >= combat.started;
      const phase = roundhouse
        ? u < a
          ? (0.2 * Math.max(0, u)) / a
          : u < r
            ? 0.2 + (0.08 * (u - a)) / (r - a)
            : Math.min(1, 0.28 + (0.72 * (u - r)) / Math.max(1, e - r))
        : lodged && u >= a
          ? u < r
            ? 0.2 + (0.025 * (u - a)) / (r - a)
            : Math.min(1, 0.225 + (0.775 * (u - r)) / Math.max(1, e - r))
          : u < a
            ? (0.2 * Math.max(0, u)) / a
            : Math.min(1, 0.2 + (0.8 * (u - a)) / (e - a));
      struck.time = phase * struck.getClip().duration;
      struck.setEffectiveTimeScale(0);
      // Lunge step into the target (research §5: attacker step 0.10–0.25 m) so strikes read at the
      // game camera: in over the anticipation, held through contact, eased back in recovery.
      this.lunge = roundhouse ? 0 : phase < 0.2 ? phase / 0.2 : phase < 0.4 ? 1 : Math.max(0, 1 - (phase - 0.4) / 0.5);
      // The feet pivot through the spin (lead foot turns on its ball, the other circles off the ground).
      if (this.ground) this.ground.pivot = roundhouse && u < r + 3;
    } else {
      this.lunge = 0;
      if (this.ground) this.ground.pivot = false;
    }
  }
  private knockdownPhase(
    base: AnimationAction,
    name: string,
    knockdown: NonNullable<SurvivorState['knockdown']>,
    tick: number,
    alpha: number,
  ): void {
    const span = knockdown.until - knockdown.started,
      split = Math.max(0, span - ticks(getUpS));
    const phase =
      name === 'knockdown'
        ? (tick + alpha - knockdown.started) / ticks(humanKnockdown.fallS)
        : (tick + alpha - knockdown.started - split) / Math.max(1, span - split);
    base.time = Math.max(0, Math.min(1, phase)) * base.getClip().duration;
    base.setEffectiveTimeScale(0);
  }
  private updateContacts(
    ground: CourierGroundContacts,
    contact: boolean,
    ride: RidePose | undefined,
    groundStride: number,
    groundRun: number,
    speed: number,
    dt: number,
    strafe: boolean,
  ): void {
    const grounded = contact && !ride;
    this.contactWeight = Math.max(0, Math.min(1, this.contactWeight + ((grounded ? 1 : -1) * dt) / 0.1));
    if (grounded)
      ground.update(
        this.locomotion.phase,
        groundStride,
        groundRun,
        this.contactWeight,
        speed,
        dt,
        courierGait,
        false,
        strafe ? this.locomotion.travel : undefined,
      );
    else ground.reset();
  }
  // Skeleton v2 swings the bag with a 2-DOF pendulum after the ride contacts (CourierLiving).
  private swingBackpack(dt: number): void {
    const target = this.rig.torso.rotation.z * -0.3;
    const springDt = Math.min(0.03, dt);
    this.secondaryVelocity += ((target - this.secondary) * 90 - this.secondaryVelocity * 15) * springDt;
    this.secondary += this.secondaryVelocity * springDt;
    if (this.backpack) this.backpack.rotation.z = this.backpackRest + this.secondary;
  }
}
