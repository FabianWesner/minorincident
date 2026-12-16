import { HeadTurn } from './motion/gaze';
import { AnimationMixer, LoopOnce, Quaternion, Vector3, type AnimationAction, type Object3D } from 'three';
import { cadenceStride, strides, strideScale } from './clips';
import { ease, pulse } from './motion/pose';
import { dogClip } from './motion/dogs';
import type { DeliveryLook } from './motion/handoff';
import { type Noise, CorgiReaction } from './motion/startle';
import { lowerTread, type StreetHeight } from '../GroundField';
import { standOnStreet } from './pawSoles';
import { GaitPhase } from './GaitPhase';
import { PawContacts } from './PawContacts';

/** E19 §5.8 corgi warning, sim-owned by the companion (lane F: `companion.warn`), plus
 * the threat's position for the head look (the caller resolves `warn.threat`). */
export interface CorgiWarning {
  stage: 'none' | 'stiffen' | 'growl' | 'bark' | 'nervous';
  threat?: number;
  toward?: { x: number; z: number } | null;
}
const warningClips = { stiffen: 'corgi-stiffen', growl: 'corgi-growl', bark: 'corgi-bark', nervous: 'corgi-nervous' } as const;
const up = new Vector3(0, 1, 0);

/** Authored four-beat walk, diagonal-pair trot and rotary gallop (beside the bicycle),
 * calm idle/sit, and the warning set with a head look toward the threat. */
export class QuadrupedAnimator {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private action: AnimationAction | undefined;
  private time = 0;
  private stoppedAt = 0;
  private readonly look = new HeadTurn();
  private readonly forward = new Vector3();
  private readonly beforeLook = new Quaternion();
  private appliedLook = false;
  private reach = 0;
  private lastCourage?: number;
  private hurtTime = -Infinity;
  pickupDistance = Infinity;
  courage = 100;
  private readonly head: Object3D | undefined;
  private readonly world = new Vector3();
  private readonly turn = new Quaternion();
  private readonly rootTurn = new Quaternion();
  private speed = 0;
  private readonly phase = new GaitPhase();
  private readonly contacts: PawContacts;
  private readonly size: number;
  private reaction?: CorgiReaction;
  parcel?: DeliveryLook;
  attention = 0;
  noise?: Noise;
  gaitPhase = 0;
  clip = 'corgi-idle';
  /** Seconds standing still before the corgi sits (the release sits it down almost at once). */
  sitAfter = 4;
  constructor(private readonly root: Object3D) {
    this.size = root.getObjectByName('root')?.userData.companionScale ?? 1;
    this.mixer = new AnimationMixer(root);
    for (const name of ['corgi-idle', 'corgi-walk', 'corgi-trot', 'corgi-gallop', 'corgi-sit', ...Object.values(warningClips)])
      this.actions.set(name, this.mixer.clipAction(dogClip(root, name)));
    this.head = root.getObjectByName('head');
    this.contacts = new PawContacts(root);
  }
  /** Scene Lab guard: how far a jointed leg's joint moved off its shoulder/hip (cm). */
  limbGapCm(): number {
    return this.contacts.limbGapCm();
  }
  update(time: number, speed: number, distance: number, warning?: CorgiWarning | null, street?: StreetHeight): void {
    this.contacts.street = street;
    if (street) standOnStreet(this.root, street);
    const dt = Math.max(0, time - this.time);
    this.time = time;
    // Smoothed ground speed: follow-steering noise must not flip gaits.
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt / 0.15));
    speed = this.speed;
    if (speed > 0.08) this.stoppedAt = time;
    const gait =
      speed > (this.clip === 'corgi-gallop' ? 5 : 5.6)
        ? 'corgi-gallop'
        : speed > (this.clip === 'corgi-trot' ? 1.2 : 1.6)
          ? 'corgi-trot'
          : speed > (this.clip === 'corgi-walk' ? 0.04 : 0.12)
            ? 'corgi-walk'
            : time - this.stoppedAt > this.sitAfter
              ? 'corgi-sit'
              : 'corgi-idle';
    // Warnings play when the dog has stopped (it stops to stiffen, §5.8); while
    // moving the gait continues and only the head looks.
    const name = warning && warning.stage !== 'none' && !strides[gait] ? warningClips[warning.stage] : gait;
    if (!this.action || name !== this.clip) {
      const previous = this.action;
      this.action = this.actions.get(name)!.reset().setEffectiveWeight(1).play();
      if (name === 'corgi-sit' || name === 'corgi-stiffen' || name === 'corgi-bark') {
        this.action.setLoop(LoopOnce, 1);
        this.action.clampWhenFinished = true;
      }
      previous?.crossFadeTo(this.action, name === 'corgi-bark' || name === 'corgi-stiffen' ? 0.08 : 0.16, false);
      this.clip = name;
    }
    const cadence = name !== 'corgi-walk' ? (name === 'corgi-gallop' ? 3.46 : 3.12) : undefined;
    const phase = this.phase.sample(0, distance, name, strideScale(this.root) * this.size, speed, cadence);
    this.gaitPhase = phase;
    if (strides[name]) {
      this.action.time = phase * this.action.getClip().duration;
      this.action.setEffectiveTimeScale(0);
    } else this.action.setEffectiveTimeScale(1);
    // A held or repeated mixer sample may skip the head track entirely.
    if (this.appliedLook) this.head!.quaternion.copy(this.beforeLook);
    this.appliedLook = false;
    this.contacts.restore();
    this.reaction?.restore();
    this.mixer.update(dt);
    if (lowerTread(street, this.root.position.x, this.root.position.z))
      (this.reaction ??= new CorgiReaction(this.root)).brace();
    this.attention = 0;
    if (this.lastCourage !== undefined && this.courage < this.lastCourage) this.hurtTime = time;
    this.lastCourage = this.courage;
    const recoil = pulse(0, 0.09, 0.46, time - this.hurtTime);
    const reach = ease(2.4, 0.55, this.pickupDistance);
    this.reach += (reach - this.reach) * (1 - Math.exp(-dt * (reach > this.reach ? 23 : 12)));
    if (recoil || this.reach > 0.001) (this.reaction ??= new CorgiReaction(this.root)).respond(this.reach, recoil);
    else if (this.noise) (this.reaction ??= new CorgiReaction(this.root)).startle(this.noise, name === 'corgi-idle');
    else if (this.parcel && (!warning || warning.stage === 'none'))
      this.attention = (this.reaction ??= new CorgiReaction(this.root)).watch(this.parcel) ?? 0;
    if (strides[name]) this.contacts.update(phase, cadenceStride(name, strideScale(this.root) * this.size, speed, cadence), name, dt);
    else this.contacts.hold(dt, name === 'corgi-idle' || name === 'corgi-sit');
    // Head look: yaw toward the threat, capped at ±50°, eased over ~200 ms.
    let target = 0;
    if (warning?.toward && warning.stage !== 'nervous' && warning.stage !== 'none') {
      this.root.getWorldPosition(this.world);
      this.root.getWorldQuaternion(this.rootTurn);
      const forward = this.forward.set(1, 0, 0).applyQuaternion(this.rootTurn);
      const dx = warning.toward.x - this.world.x,
        dz = warning.toward.z - this.world.z;
      const yaw = Math.atan2(forward.z * dx - forward.x * dz, forward.x * dx + forward.z * dz);
      target = Math.max(-0.87, Math.min(0.87, yaw)) * ease(Math.PI / 2, 1.2, Math.abs(yaw));
    }
    if (this.head) {
      this.beforeLook.copy(this.head.quaternion);
      this.appliedLook = true;
      const axis = this.forward.set(1, 0, 0).applyQuaternion(this.head.quaternion);
      const authored = Math.atan2(-axis.z, axis.x);
      const yaw = this.look.sample(time, authored + target, warning?.toward ? warning.threat : undefined);
      this.head.quaternion.premultiply(this.turn.setFromAxisAngle(up, yaw - authored));
    }
  }
}
