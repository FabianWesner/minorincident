// The way her head moves with her own feet: down when one lands, up over the leg that stands, a little to its side.
import { type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Figure } from '../../core/figure';
import { clamp, mix } from '../../core/math';

const degree = Math.PI / 180, turn = 2 * Math.PI;
/** What the lens keeps looking at, metres ahead: only what is nearer moves in the picture. */
const steady = 12;
type Move = { up: number; side: number; roll: number; nod: number };
const none = (): Move => ({ up: 0, side: 0, roll: 0, nod: 0 });
const blend = (a: Move, b: Move, t: number): Move => ({ up: mix(a.up, b.up, t), side: mix(a.side, b.side, t), roll: mix(a.roll, b.roll, t), nod: mix(a.nod, b.nod, t) });
const at = new Vector3(), right = new Vector3();

export class Steps {
  /** Feet that have landed since the level began. */
  landed = 0;
  /** Where her eyes are without it. */
  readonly eye = new Vector3();
  private now = none();
  /** The last ticks, oldest first. */
  private past: { tick: number; move: Move }[] = [];
  private tick = -1;
  /** Steps taken, as a clock that runs through each of them; what it still has to catch up with the foot; which foot an even one is. */
  private beat = 0; private late = 0; private even = 0;
  private readonly air = [false, false];
  private go = 0; private calm = 1;
  /** Seconds since the last landing, and how hard it was. */
  private since = 9; private hard = 0;
  private ground = 0; private climb = 0;

  /** Once per tick of the figure. */
  step(f: Figure, tick: number) {
    if (tick === this.tick) return;
    const n = tick - this.tick, { gait } = f, { feet } = gait;
    this.tick = tick;
    if (n < 0 || n > 6 || f.mode !== 'up') {
      this.now = none(); this.past = [];
      this.go = this.late = this.climb = 0; this.since = 9; this.ground = gait.support;
      feet.forEach((foot, i) => (this.air[i] = foot.swing));
      return;
    }
    const dt = n / 60, walks = gait.moving || (gait.speed > 0.15 && feet.some(x => x.swing));
    // The first step begins in the middle of the way up.
    if (!this.go && walks) { this.beat = 0.45; this.late = 0; this.even = feet[0].swing ? 1 : 0; }
    this.go = clamp(this.go + (walks ? dt / 0.25 : -dt / 0.35), 0, 1);
    const pace = Math.max(0.2, gait.cycle / 2), catches = this.late * Math.min(1, 9 * dt);
    if (this.go) { this.beat += dt / pace + catches; this.late -= catches; }
    this.since += dt;
    feet.forEach((foot, i) => {
      const lands = this.air[i] && !foot.swing;
      this.air[i] = foot.swing;
      if (!lands || !walks) return;
      this.landed++;
      const whole = Math.round(this.beat + this.late);
      this.late = clamp(whole - this.beat, -0.35, 0.35);
      if ((whole + this.even) % 2 !== i) this.even = 1 - this.even;
      const drop = foot.y - this.ground;
      this.climb = Math.abs(drop) < 0.03 ? 0 : clamp(drop, -0.3, 0.3);
      this.ground = foot.y;
      this.since = 0;
      this.hard = mix(0.004, 0.009, gait.run) + 0.03 * Math.max(0, -this.climb);
    });
    const { run } = gait, { hurtL, hurtR } = f.intent, foot = (Math.floor(this.beat) + this.even) % 2, sore = (foot ? hurtR - hurtL : hurtL - hurtR);
    const aims = f.hold || f.actor.name === 'aim';
    this.calm += ((aims ? 0.33 : 1) - this.calm) * Math.min(1, 8 * dt);
    const e = this.go * this.go * (3 - 2 * this.go) * clamp(0.35 + gait.speed / 2.4, 0.5, 1) * this.calm, limps = 1 + (sore > 0 ? 0.8 : 0.4) * sore;
    const round = turn * this.beat, over = Math.sin(Math.PI * (this.beat % 1)) * (foot ? 1 : -1), t = this.since / 0.045;
    const next = {
      up: e * (-mix(0.0115, 0.019, run) * limps * Math.cos(round - 0.75) - (this.climb / turn) * 0.85 * Math.sin(round) - this.hard * t * Math.exp(1 - t)),
      side: e * mix(0.012, 0.008, run) * over,
      roll: e * mix(0.32, 0.55, run) * degree * over,
      nod: e * mix(0.1, 0.16, run) * degree * Math.cos(round - 1.1),
    };
    // No jerk where a foot comes sooner than its beat.
    const soft = 1 - Math.exp(-45 * dt), { now } = this;
    this.now = blend(now, next, soft);
    this.past.push({ tick, move: this.now });
    if (this.past.length > 4) this.past.shift();
  }

  /** What was at a time between two ticks. */
  private when(time: number): Move | undefined {
    const { past } = this, i = past.findIndex(p => p.tick >= time);
    if (i < 1) return past.at(i)?.move;
    const a = past[i - 1], b = past[i];
    return blend(a.move, b.move, (time - a.tick) / (b.tick - a.tick));
  }

  /** Moves the lens as her head goes; `time`: tick and share of the next one; `share`: how much of it. The lens is set before the
   * figure of this picture is solved, so it takes the movement one tick late: with uneven ticks it stood still and jumped. */
  move(camera: PerspectiveCamera, time: number, share: number) {
    this.eye.copy(camera.position);
    const move = share ? this.when(time - 2) : undefined;
    if (!move || (!move.up && !move.side)) return;
    const of = (k: keyof Move) => move[k] * share;
    camera.getWorldDirection(at).multiplyScalar(steady).add(camera.position);
    right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    camera.position.addScaledVector(right, of('side'));
    camera.position.y += of('up');
    camera.lookAt(at);
    camera.rotateX(-of('nod'));
    camera.rotateZ(-of('roll'));
    camera.updateMatrixWorld();
  }
}
