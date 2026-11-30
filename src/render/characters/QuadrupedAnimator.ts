import { AnimationMixer, LoopOnce, Quaternion, Vector3, type AnimationAction, type Object3D } from 'three';
import { cadenceStride, retargetClip, strides, strideScale } from './clips';
import { GaitPhase } from './GaitPhase';
import { PawContacts } from './PawContacts';

/** E19 §5.8 corgi warning, sim-owned by the companion (lane F: `companion.warn`), plus
 * the threat's position for the head look (the caller resolves `warn.threat`). */
export interface CorgiWarning {
  stage: 'none' | 'stiffen' | 'growl' | 'bark' | 'nervous';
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
  private look = 0;
  private readonly head: Object3D | undefined;
  private readonly world = new Vector3();
  private readonly turn = new Quaternion();
  private readonly rootTurn = new Quaternion();
  private speed = 0;
  private readonly phase = new GaitPhase();
  private readonly contacts: PawContacts;
  gaitPhase = 0;
  clip = 'corgi-idle';
  /** Seconds standing still before the corgi sits (the L10 release sits it down almost at once). */
  sitAfter = 4;
  constructor(private readonly root: Object3D) {
    this.mixer = new AnimationMixer(root);
    for (const name of ['corgi-idle', 'corgi-walk', 'corgi-trot', 'corgi-gallop', 'corgi-sit', ...Object.values(warningClips)])
      this.actions.set(name, this.mixer.clipAction(retargetClip(root, name)));
    this.head = root.getObjectByName('head');
    this.contacts = new PawContacts(root);
  }
  /** Scene Lab guard: how far a jointed leg's joint moved off its shoulder/hip (cm). */
  limbGapCm(): number {
    return this.contacts.limbGapCm();
  }
  update(time: number, speed: number, distance: number, warning?: CorgiWarning | null): void {
    const dt = Math.max(0, time - this.time);
    this.time = time;
    // Smoothed ground speed: follow-steering noise must not flip gaits (PO #4 flicker).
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
    const phase = this.phase.sample(0, distance, name, strideScale(this.root), speed);
    this.gaitPhase = phase;
    if (strides[name]) {
      this.action.time = phase * this.action.getClip().duration;
      this.action.setEffectiveTimeScale(0);
    } else this.action.setEffectiveTimeScale(1);
    this.contacts.restore();
    this.mixer.update(dt);
    if (strides[name]) this.contacts.update(phase, cadenceStride(name, strideScale(this.root), speed), name, dt);
    else this.contacts.hold(dt, name === 'corgi-idle' || name === 'corgi-sit');
    // Head look: yaw toward the threat, capped at ±50°, eased over ~200 ms.
    let target = 0;
    if (warning?.toward && warning.stage !== 'nervous' && warning.stage !== 'none') {
      this.root.getWorldPosition(this.world);
      this.root.getWorldQuaternion(this.rootTurn);
      const forward = new Vector3(1, 0, 0).applyQuaternion(this.rootTurn);
      const dx = warning.toward.x - this.world.x,
        dz = warning.toward.z - this.world.z;
      target = Math.max(-0.87, Math.min(0.87, Math.atan2(-(forward.x * dz - forward.z * dx), forward.x * dx + forward.z * dz)));
    }
    this.look += (target - this.look) * (1 - Math.exp(-12 * dt));
    if (this.head && Math.abs(this.look) > 1e-3) this.head.quaternion.premultiply(this.turn.setFromAxisAngle(up, this.look));
  }
}
