import { Leaning } from './leaning';
import { expression, type Expression } from './courierFace';
import { emotionField } from './emotion/field';
import { courierChannels } from './emotion/faces';
import { markerAnchor } from '../../presentation/markerAnchor';
import { presentationOf } from '../../presentation/levelPresentation';
import { speakingNpc } from '../npc/talkingNpc';
import { fixationSeconds } from './motion/gaze';
import { courierHeight, rootHeight, StepHeight } from './footSupport';
import type { StreetHeight } from '../GroundField';
import type { StagedCourier } from '../levelView';
import { Quaternion, Vector3 } from 'three';
import { lerp } from '../../core/maths';
import type { SurvivorState } from '../../data/survivor';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { BicycleView } from '../BicycleView';
import type { Vfx } from '../vfx/Vfx';
import type { CharacterView } from './CharacterView';
import type { carTransitionPose } from './carTransition';

/** Bat roundhouse body turn (presentation only; the sim sweep strikes each target as this angle passes it):
 * a short coil against the swing in the windup, the full circle linearly over the active window. */
export function roundhouseSpin(attack: { started: number; activeAt: number; recoveryAt: number }, time: number): number {
  const u = time - attack.started,
    a = attack.activeAt - attack.started,
    r = attack.recoveryAt - attack.started;
  if (u < a) {
    const t = Math.max(0, u) / Math.max(1, a);
    return -0.45 * t * t * (3 - 2 * t);
  }
  return u >= r ? 0 : -0.45 + ((Math.PI * 2 + 0.45) * (u - a)) / Math.max(1, r - a);
}

/** Per-frame courier pose from the sim: interpolated position and facing, the hit-stop freeze, the bicycle ride,
 * the threat glance and the saddle/handlebar contacts. */
export class CourierPresenter {
  presentedStage: StagedCourier | undefined;
  /** What she plays in this picture: the level's part for her, or else her own when she pushes something. */
  stage: StagedCourier | undefined;
  private readonly leaning = new Leaning();
  private hitStopTick = 0;
  private frozenStarted = -1;
  private frozenPose: SurvivorState | null = null;
  private wasPointerFacing = false;
  private readonly bikeOrientation = new Quaternion();
  private readonly seat = new Vector3();
  private readonly ground = new StepHeight();
  private heldThreat = 0;
  private acquired = -Infinity;
  private readonly glance = new Vector3();
  private readonly gripL = new Vector3();
  private readonly gripR = new Vector3();
  constructor(private readonly world: SimWorld) {}
  /** Combat levels: keep a pose copy the hit-stop freezes into. */
  capture(survivor: SurvivorState | undefined): void {
    this.frozenPose = survivor ? structuredClone(survivor) : null;
  }
  reset(): void {
    this.frozenStarted = -1;
    this.frozenPose = null;
    this.completed = -1;
    this.reliefUntil = this.acquired = -Infinity;
    this.heldThreat = 0;
    this.wasPointerFacing = false;
  }
  present(
    character: CharacterView,
    survivor: SurvivorState,
    bicycle: BicycleView | null,
    vfx: Vfx | null,
    carPose: ReturnType<typeof carTransitionPose>,
    alpha: number,
    aspect: number,
    street?: StreetHeight,
  ): void {
    const player = this.world.entities.get(1)!,
      current = player.transform,
      previous = this.world.previousPlayer;
    // Portrait hero readability supplements the seven-metre camera floor; collision stays in metres.
    const staged = this.presentedStage,
      own = !carPose && !character.sight && (!staged || staged.atEase);
    this.stage = (own ? this.leaning.stage(this.world, survivor, (this.world.tick + alpha) / 60) : undefined) ?? staged;
    const exchange = this.stage?.exchange;
    const approach = exchange?.step?.weight ?? (exchange ? 1 : 0);
    character.scale.setScalar(aspect < 1 ? 1.25 - 0.25 * approach : 1);
    character.position.set(
      lerp(previous?.x ?? current.x, current.x, alpha),
      lerp(previous?.y ?? current.y, current.y, alpha) - 0.7,
      lerp(previous?.z ?? current.z, current.z, alpha),
    );
    vfx?.motion.place(player.id, character.position);
    const from = previous?.yaw ?? current.yaw;
    const striking = !!survivor.attack && this.world.tick < survivor.attack.endsAt;
    const input = this.world.inputFrame;
    const pointerFacing = input.strafe && input.aimSource === 'pointer' ? input.aim : null;
    // The input's follow-through already owns the full 0.45 s grace. Do not
    // append another presentation turn after handing facing back to walking.
    const resumeWalking = this.wasPointerFacing && !pointerFacing && Math.hypot(survivor.velocity.x, survivor.velocity.z) > 0.1;
    this.wasPointerFacing = !!pointerFacing;
    const riding = this.world.entities.get(1)?.riding;
    const pavement = street;
    if (riding !== undefined || carPose || this.stage?.seat) street = undefined;
    if (street) this.followStreet(character.position, street, exchange, alpha);
    else this.ground.reset();
    const mountedFrame = riding !== undefined && bicycle?.frameOrientation(this.bikeOrientation);
    const stopped = this.freezeOnHit(vfx, survivor);
    character.face(
      this.stage?.facingYaw ??
        (carPose
          ? carPose.yaw
          : mountedFrame
            ? current.yaw
            : pointerFacing
              ? -Math.atan2(pointerFacing.z, pointerFacing.x)
              : from + Math.atan2(Math.sin(current.yaw - from), Math.cos(current.yaw - from)) * alpha),
      (this.world.tick + alpha) / 60,
      striking,
      mountedFrame ? this.bikeOrientation : undefined,
      striking && survivor.attack!.style === 'roundhouse'
        ? roundhouseSpin(survivor.attack!, (stopped ? this.hitStopTick : this.world.tick) + (stopped ? 1 : alpha) - 1)
        : 0,
      resumeWalking || this.stage?.snapFacing,
    );
    // E19 courier: the bicycle sim (lane F) marks the rider; the bike's crank/steer drive the pose.
    const bike =
      riding === undefined
        ? undefined
        : (this.world.entities.get(riding) as { bicycle?: { pedal: number; steer: number } } | undefined)?.bicycle;
    const seat = this.stage?.seat;
    // Snap the heading before posing, then pin the seat after contact blending.
    if (seat) character.face(seat.yaw, (this.world.tick + alpha) / 60, false, undefined, 0, true);
    const animator = character.characterFor(survivor.variant)?.animator;
    if (animator) {
      const hit = vfx?.motion.contacts.get(1);
      animator.lastContact = hit?.tick ?? -1;
      animator.strikePoint = hit?.position;
    }
    if (animator) animator.combatOffsets = !carPose && !seat ? vfx?.motion.pose(player) : undefined;
    character.update(
      this.stage?.pose ?? carPose?.pose ?? (stopped && this.frozenPose ? this.frozenPose : survivor),
      stopped ? this.hitStopTick : this.world.tick,
      stopped ? 1 : alpha,
      riding === undefined
        ? undefined
        : {
            pedal: bicycle?.presentedRide?.pedal ?? bike?.pedal ?? this.world.tick * 0.12,
            steer: bicycle?.presentedRide?.steer ?? bike?.steer ?? 0,
          },
      !!input.strafe && !carPose && riding === undefined,
      street,
    );
    if (seat) character.position.set(seat.x, seat.y, seat.z);
    const aiming = !!input.aim && riding === undefined && (input.strafe || !!this.world.systems.combat?.runner.gunReady?.ticks);
    if (character.skinActive) character.glanceAt(this.attention(player, survivor, striking || aiming));
    // Riding: the pelvis sits on the saddle, measured from the bike's `seat` node every frame (any heading, lean or turn).
    if (character.skinActive) character.applyRideContacts(riding !== undefined ? bicycle?.riderContacts() : undefined, pavement);
    else if (riding !== undefined && bicycle) this.ride(character, bicycle);
    if (character.skinActive) {
      const ridingNow = riding !== undefined || !!carPose || !!this.world.systems.vehicles?.active;
      const relieved = this.world.tick < this.reliefUntil || !!exchange;
      const hp = player.health.current / player.health.max;
      const state = expression(survivor, this.world.tick, hp, ridingNow, aiming, this.danger, this.talking, relieved);
      this.emote(character, player, survivor, state, striking, aiming, relieved, (this.world.tick + alpha) / 60);
    }
    const rig = character.characterFor(survivor.variant)?.rig;
    if (rig && !character.sight && ['knockdown', 'get-up', 'die'].includes(survivor.animation))
      vfx?.motion.collisions.courier(player, rig, character.position, survivor.animation === 'get-up');
    if (rig && !character.sight && character.visible && player.health.current > 0) vfx?.motion.wounds.courier(rig);
    bicycle?.carry(character.carriedParcel);
  }
  private followStreet(position: Vector3, street: StreetHeight, exchange: StagedCourier['exchange'], alpha: number) {
    const { x, y, z } = position;
    const base = rootHeight(x, y, z, street);
    const step = exchange?.step;
    if (step) {
      position.x += step.x;
      position.z += step.z;
    }
    const floor = step ? lerp(base, street(x + step.x, z + step.z) ?? base, step.weight) : base;
    const height = courierHeight(position.x, position.z, floor, street);
    position.y = this.ground.follow(height, (this.world.tick + alpha) / 60);
  }
  private ride(character: CharacterView, bicycle: BicycleView) {
    if (!bicycle.seatWorld(this.seat)) return;
    character.seatPelvis(this.seat, -0.04);
    if (bicycle.gripsWorld(this.gripL, this.gripR)) character.holdHandlebar(this.gripL, this.gripR);
  }
  /** The courier's own emotion (emotion/model.ts) blended under the weapon action's authored face. */
  private emote(
    character: CharacterView,
    player: EntitySnapshot,
    survivor: SurvivorState,
    state: Expression,
    striking: boolean,
    aiming: boolean,
    relieved: boolean,
    time: number,
  ) {
    const started = performance.now();
    const field = emotionField(this.world);
    const face = field.face(player, time, player.transform.x, player.transform.z, {
      dead: state === 'dead',
      down: state === 'down',
      attacking: striking || state === 'squint' || state === 'brace' || state === 'wince' || state === 'effort',
      aiming,
      running: survivor.animation === 'run',
      carrying: !!character.carriedParcel,
      talking: this.talking,
      relief: relieved,
      yaw: player.transform.yaw,
    });
    character.express(time, state, courierChannels(face, this.channels), face.blink);
    field.people.ms += performance.now() - started;
  }
  private completed = -1;
  private reliefUntil = -Infinity;
  private danger = false;
  private readonly channels: number[] = [];
  private talking = false;

  private attention(actor: EntitySnapshot, pose: SurvivorState, aiming: boolean): Vector3 | null {
    const player = actor.transform;
    const { tick, systems, inputFrame } = this.world;
    const mission = systems.missions;
    const completed = mission ? mission.state.completedObjectives.length + mission.state.stats.rescued : 0;
    if (this.completed >= 0 && completed > this.completed) this.reliefUntil = tick + 90;
    this.completed = completed;
    const say = presentationOf(this.world).story?.bubble?.(this.world);
    const speaker = say && tick >= say.at && tick < say.until ? say.id : 0;
    this.talking = speaker === 1;
    let partner = speaker > 1 ? this.world.entities.get(speaker) : undefined;
    let dog: EntitySnapshot | undefined;
    let nearby = 0;
    const subtitle = mission?.state.subtitle;
    const dialogue = !speaker && subtitle && subtitle.until > tick;
    let held: EntitySnapshot | undefined;
    let best: EntitySnapshot | undefined,
      distance = 36;
    for (const e of this.world.entities.iterate()) {
      if (e.companion && !e.hidden && e.companion.state !== 'hide') dog = e;
      if (dialogue && (e.civilian || e.escort) && !partner && e.id !== 1 && !e.hidden && speakingNpc(this.world, e.id)) partner = e;
      if (e.id === 1 || e.faction !== 'infected' || e.hidden || e.infected?.hidden || e.corpse || e.health.current <= 0) continue;
      const d = (e.transform.x - player.x) ** 2 + (e.transform.z - player.z) ** 2;
      const age = (this.world.tick - this.acquired) / 60;
      if (e.id === this.heldThreat && age >= 0 && age < fixationSeconds && d < 36) {
        held = e;
      }
      if (d < 16) nearby++;
      if (d < distance) {
        distance = d;
        best = e;
      }
    }
    this.danger = distance < 2.6 ** 2 || nearby >= 3;
    if (held && distance > 1) best = held;
    if (best?.id !== this.heldThreat) {
      this.heldThreat = best?.id ?? 0;
      this.acquired = this.world.tick;
    }
    const level = player.y + 0.52;
    if (aiming) {
      const runner = systems.combat?.runner;
      const shot = runner?.running[runner.loadout.state.selectedSide];
      const target = shot?.target === undefined ? undefined : this.world.entities.get(shot.target);
      if (target && !target.hidden && target.health.current > 0)
        return this.glance.set(target.transform.x, Math.min(level, target.transform.y + 0.48), target.transform.z);
      const point = shot?.aimPoint ?? inputFrame.aimPoint;
      if (point) return this.glance.set(point.x, level, point.z);
      const aim = shot?.aim ?? inputFrame.aim;
      if (aim) return this.glance.set(player.x + aim.x * 5, level, player.z + aim.z * 5);
      return null;
    }
    const focus = this.danger ? best : (partner ?? best);
    if (focus) return this.glance.set(focus.transform.x, Math.min(level, focus.transform.y + 0.48), focus.transform.z);
    if (pose.animation !== 'idle') return null;
    if (dog && tick % 480 < 66 && Math.hypot(player.x - dog.transform.x, player.z - dog.transform.z) < 4)
      return this.glance.set(dog.transform.x, dog.transform.y, dog.transform.z);
    const marker = markerAnchor(mission);
    return marker ? this.glance.set(marker.x, level, marker.z) : null;
  }
  private freezeOnHit(vfx: Vfx | null, survivor: SurvivorState) {
    const stopped = vfx?.hitStop.active(vfx.time) ?? false;
    if (stopped && vfx!.hitStop.started !== this.frozenStarted && this.frozenPose) {
      this.frozenStarted = vfx!.hitStop.started;
      this.hitStopTick = this.world.tick;
      const velocity = this.frozenPose.velocity,
        checkpoint = this.frozenPose.checkpoint;
      Object.assign(this.frozenPose, survivor);
      this.frozenPose.velocity = velocity;
      Object.assign(velocity, survivor.velocity);
      this.frozenPose.checkpoint = checkpoint;
      Object.assign(checkpoint, survivor.checkpoint);
    }
    return stopped;
  }
}
