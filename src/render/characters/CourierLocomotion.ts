import { LoopRepeat, Vector3, type AnimationAction, type Object3D } from 'three';
import type { SurvivorState } from '../../data/survivor';
import type { CourierGroundContacts } from './CourierGroundContacts';
import { strideScale } from './clips';
import { ease } from './motion/pose';

const startS = 0.18;
const stopS = 0.22;
const turnS = 0.366;
const reversalRate = 1.6;
const resumeStepS = 0.1;
const speedSmoothingS = 0.1;
const locomotionFadeS = 0.2;
const replantDistanceM = 1;
const replantSpeedMps = 10;
const cutDistanceM = 3;
// One cycle contains two steps. The fitted legs have roughly 55 cm of
// useful travel in stance. As speed rises the flight phase grows longer.
const fittedCyclesPerS = { walk: 1.84, run: 2.32 };
const runRangeMps = { walk: 2.05, sprint: 4.25 };
const walkBlendMps = 1.48;
const pivotSpeedMps = 0.24;
const loadWeight = 0.46;
const moveThresholdMps = { run: 2.5, stop: 0.06, start: 0.16 };
const firstStance = 0.26;

/** One stride clock drives both the base actions and the courier's contacts. */
export class CourierLocomotion {
  private turnPhase = 1;
  private turnSide = 0;
  private moving = false;
  phase = 0;
  private readonly worldPosition = new Vector3();
  private lastPosition: { x: number; z: number } | undefined;
  readonly travel = { x: 0, z: 0 };
  private transitionUntil = 0;
  private locoSpeed = 0;
  private locoWeight = 1;
  private pitch = 0;
  private bank = 0;

  constructor(
    private readonly root: Object3D,
    private readonly actions: ReadonlyMap<string, AnimationAction>,
    private readonly strides: Record<string, number>,
    private readonly ground?: CourierGroundContacts,
  ) {}

  /** Ground speed of the drawn figure (world travel of the view parent, else the sim velocity); also records twin-stick travel. */
  measureSpeed(pose: SurvivorState, dt: number): number {
    // The view parent follows the collision-resolved, interpolated sim position.
    const position = this.root.parent ? this.root.getWorldPosition(this.worldPosition) : undefined;
    let traveled: number | undefined;
    this.travel.x = pose.velocity.x;
    this.travel.z = pose.velocity.z;
    if (position) {
      if (this.lastPosition && dt > 0) {
        this.travel.x = (position.x - this.lastPosition.x) / dt;
        this.travel.z = (position.z - this.lastPosition.z) / dt;
      }
      if (this.lastPosition && dt > 0) traveled = Math.hypot(position.x - this.lastPosition.x, position.z - this.lastPosition.z);
      this.lastPosition = { x: position.x, z: position.z };
    }
    // A one-tick blast or a replay cut leaves both anchors behind the
    // character. Replant at the new location and retain the authored flinch.
    if (this.ground && traveled !== undefined && dt > 0 && (traveled > replantDistanceM || traveled > replantSpeedMps * dt)) {
      this.ground?.reset();
      this.pitch = this.bank = 0;
      this.travel.x = pose.velocity.x;
      this.travel.z = pose.velocity.z;
      return Math.hypot(this.travel.x, this.travel.z);
    }
    return traveled !== undefined && dt > 0 ? (traveled > cutDistanceM ? 0 : traveled / dt) : Math.hypot(pose.velocity.x, pose.velocity.z);
  }

  /** Speed error against the gait filter anticipates acceleration and reverses under braking.
   * Keep the hip and shoe targets on the measured path and counter-rotate the head. */
  momentum(torso: Object3D, head: Object3D, speed: number, turn: number, dt: number, enabled: boolean) {
    if (!enabled || dt > 0.15) {
      this.pitch = this.bank = 0;
      return;
    }
    const follow = 1 - Math.exp(-dt / 0.075);
    const pitch = Math.max(-0.15, Math.min(0.13, (this.locoSpeed - speed) * 0.086));
    const bank = -turn * 0.135 * ease(0.35, 3.8, speed);
    this.pitch += (pitch - this.pitch) * follow;
    this.bank += (bank - this.bank) * follow;
    torso.rotateZ(this.pitch);
    torso.rotateX(this.bank);
    head.rotateZ(-0.55 * this.pitch);
    head.rotateX(-0.45 * this.bank);
  }

  select(speed: number, time: number, turn: number, previous: string): string {
    const threshold = this.moving ? moveThresholdMps.stop : turn ? pivotSpeedMps : moveThresholdMps.start;
    let name = speed > moveThresholdMps.run ? 'run' : speed > threshold ? 'walk' : 'idle';
    const moving = name !== 'idle';
    if (moving !== this.moving) {
      // Crossing a riser can arrest horizontal motion for a few ticks.
      // Let the same foot finish its step instead of replaying takeoff.
      const resuming = this.ground && moving && time < this.transitionUntil - stopS + resumeStepS;
      this.moving = moving;
      if (resuming) {
        this.transitionUntil = time;
        return name;
      }
      this.transitionUntil = time + (moving ? startS : stopS);
      name = moving ? 'start' : 'stop';
      // Fitted courier: start mid-stance so the first step is a real step (one foot swings at once, the other releases within reach).
      if (moving && this.ground) this.phase = firstStance;
    } else if (time < this.transitionUntil) name = previous === 'start' ? 'start' : 'stop';
    if (!moving && turn) name = turn > 0 ? 'turn-left' : 'turn-right';
    return name;
  }
  get isMoving() {
    return this.moving;
  }

  /** Match the smoothed speed to the displayed stride, with a cadence cap for short legs. */
  blend(speed: number, dt: number, time: number, loco: boolean, turn: number, fade: number) {
    this.locoSpeed += (speed - this.locoSpeed) * (1 - Math.exp(-dt / speedSmoothingS));
    this.locoWeight = Math.max(0, Math.min(1, this.locoWeight + ((loco ? 1 : -1) * dt) / (loco ? locomotionFadeS : fade)));
    const s = this.locoSpeed,
      move = ease(moveThresholdMps.stop, walkBlendMps, s),
      run = ease(runRangeMps.walk, runRangeMps.sprint, s);
    // Keep the distance and the cap on the same clock through abrupt
    // accelerations. A smoothed denominator can briefly double the cadence.
    const impact = ease(runRangeMps.walk, runRangeMps.sprint, speed);
    const cadence = fittedCyclesPerS.walk + (fittedCyclesPerS.run - fittedCyclesPerS.walk) * impact;
    const stride = Math.max(
      (this.strides.walk + (this.strides.run - this.strides.walk) * run) * strideScale(this.root),
      this.ground ? speed / cadence : s / (2 + 0.7 * run),
    );
    if (this.ground ? this.moving : s > 0.01) this.phase = (this.phase + ((this.ground ? speed : s) * dt) / stride) % 1;
    const weights: [string, number][] = [
      ['idle', 1 - move],
      ['walk', move * (1 - run)],
      ['run', move * run],
    ];
    const changing = Math.min(1, Math.max(0, 1 - (this.transitionUntil - time) / (this.moving ? startS : stopS)));
    // Finish the foot transfer even when the heading settles early.
    if (this.turnPhase === 1 && turn !== this.turnSide) {
      this.turnSide = turn;
      if (turn) this.turnPhase = 0;
    }
    const reversing = turn && turn !== this.turnSide;
    this.turnPhase = Math.min(1, this.turnPhase + (dt * (reversing ? reversalRate : 1)) / turnS);
    const pivot = (1 - move) * (1 - ease(0.76, 1, this.turnPhase)) * ease(0, 0.31, this.turnPhase);
    weights[0][1] -= pivot;
    weights.push(['turn-left', this.turnSide > 0 ? pivot : 0], ['turn-right', this.turnSide < 0 ? pivot : 0]);
    const load = loco ? (1 - pivot) * loadWeight * ease(0, 0.42, changing) * (1 - ease(0.51, 1, changing)) : 0;
    for (const entry of weights) entry[1] *= 1 - load;
    weights.push(['start', this.moving ? load : 0], ['stop', this.moving ? 0 : load]);
    for (const [clip, w] of weights) {
      const action = this.actions.get(clip)!;
      if (!action.isRunning()) action.reset().setLoop(LoopRepeat, Infinity).play();
      action.enabled = true;
      action.stopFading();
      if (clip !== 'idle') {
        const phase = clip === 'start' || clip === 'stop' ? changing : clip.startsWith('turn-') ? this.turnPhase : this.phase;
        action.time = phase * action.getClip().duration;
        action.setEffectiveTimeScale(0);
      } else action.setEffectiveTimeScale(1);
      action.setEffectiveWeight(w * this.locoWeight);
    }
    const clip = loco ? weights.reduce((a, b) => (b[1] > a[1] ? b : a))[0] : undefined;
    return { groundStride: stride, groundRun: this.ground ? Math.max(run, impact) : run, clip, move, run, weight: this.locoWeight };
  }
}
