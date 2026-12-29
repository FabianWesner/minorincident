import { balanceGaze } from './motion/gaze';
import { AnimationMixer, LoopOnce, Vector3, type AnimationAction, type Object3D } from 'three';
import { cadenceStride, retargetClip, settleGroundPose, strideScale, strides } from './clips';
import { movementClip } from './motion/pose';
import { residents } from './motion/residents';
import { turned } from './motion/infected';
import { fieldBearing, personalize } from './motion/bearing';
import { GroundContacts } from './GroundContacts';
import { GaitPhase } from './GaitPhase';
import type { CharacterRig } from './rig';
/** Escort figures use the same distance clock and fades as instanced civilians. */
export class NpcAnimator {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private current?: AnimationAction;
  private clip = '';
  private time = 0;
  private readonly phase = new GaitPhase();
  private readonly ground: GroundContacts;
  private readonly scale = new Vector3();
  private readonly reach: number;
  constructor(private readonly root: Object3D) {
    this.mixer = new AnimationMixer(root);
    const rig = Object.fromEntries(
      ['hip', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR'].map(name => [name, root.getObjectByName(name)!]),
    ) as CharacterRig;
    rig.root = root;
    this.ground = new GroundContacts(rig);
    this.reach =
      (rig.legL.getWorldPosition(new Vector3()).distanceTo(rig.shinL.getWorldPosition(new Vector3())) +
        rig.shinL.getWorldPosition(new Vector3()).distanceTo(rig.footL.getWorldPosition(new Vector3()))) /
      root.getWorldScale(this.scale).y;
    const id = root.userData.fieldResident;
    for (const name of ['idle', 'npc-walk', 'run', 'death-side']) {
      const base = retargetClip(root, name);
      const clip = id
        ? movementClip(root, name, base.duration, t => {
            const p = (residents[name] ?? turned[name])(t);
            personalize(p, id, name, t);
            fieldBearing(p, id, name, t);
            balanceGaze(p, id, name);
            return p;
          })
        : base;
      this.actions.set(name, this.mixer.clipAction(clip));
    }
  }
  get currentClip(): string {
    return this.clip;
  }
  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
  update(time: number, speed: number, distance: number, down: boolean): void {
    const name = down
      ? 'death-side'
      : speed > (this.clip === 'run' ? 2.2 : 2.5)
        ? 'run'
        : speed > (this.clip === 'npc-walk' ? 0.04 : 0.12)
          ? 'npc-walk'
          : 'idle';
    if (name !== this.clip) {
      const previous = this.current;
      this.current = this.actions.get(name)!.reset().setEffectiveWeight(1).play();
      if (down) {
        this.current.setLoop(LoopOnce, 1);
        this.current.clampWhenFinished = true;
        // A restored body is already down. Live falls play through to the hold.
        if (!previous) this.current.time = this.current.getClip().duration;
      }
      previous?.crossFadeTo(this.current, 0.2, false);
      this.clip = name;
    }
    const phase = this.phase.sample(0, distance, name, strideScale(this.root), speed);
    if (strides[name]) {
      for (const [clip, action] of this.actions)
        if (strides[clip]) {
          action.time = phase * action.getClip().duration;
          action.setEffectiveTimeScale(0);
        }
    } else this.current?.setEffectiveTimeScale(1);
    this.ground.restore();
    this.mixer.update(Math.max(0, time - this.time));
    this.time = time;
    if (strides[name]) {
      const stride = cadenceStride(name, strideScale(this.root), speed),
        run = name === 'run' ? 1 : 0;
      this.ground.update(
        phase,
        stride,
        run,
        1,
        Math.min(0.55 - 0.31 * run, (this.reach * this.root.getWorldScale(this.scale).y * 0.75) / stride),
      );
    } else this.ground.reset();
    settleGroundPose(this.root);
  }
}
