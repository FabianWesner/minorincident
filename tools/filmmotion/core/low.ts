// What somebody who crawls does to a standing one: a hand goes for the ankle, or the mouth for the shin. It is laid over the plan of the crawl
// (crawl.ts); the other hand stays on the ground and carries.
import type { Crawl } from './crawl';
import type { Intent } from './gait';
import { ease, mix, qrot } from './math';
import { A, P, type Pose } from './pose';
import { B, type Skeleton } from './skeleton';

export class Low {
  name: '' | 'grab' | 'snap' = '';
  t = 0;
  hitAt = 0;
  /** Which hand goes, 0 left; -1 none. */
  hand = -1;
  /** Ticks to the hit after this one. */
  due?: number;
  /** Seconds it holds on after the hit. */
  hold = 0;
  /** Where the middle of the palm, or the mouth, belongs. */
  target = [0, 0, 0];
  private readonly from = [0, 0, 0];
  private readonly wrist = [0, 0, 0];
  constructor(private readonly s: Skeleton, private readonly arms: Crawl) {}
  start(name: 'grab' | 'snap', hit: number, hand: number) {
    this.name = name; this.t = 0; this.hitAt = hit; this.hand = hand; this.hold = 0.3; this.due = undefined;
    if (hand >= 0) this.arms.hands[hand].from = this.arms.hands[hand].at.slice();
    if (hand >= 0) for (let k = 0; k < 3; k++) this.from[k] = this.arms.hands[hand].at[k] + (k === 1 ? this.arms.palm[hand] : 0);
  }
  stop() {
    const h = this.arms.hands[this.hand];
    // The crawl puts the hand down from where it is.
    if (h && this.name) { for (let k = 0; k < 3; k++) h.from[k] = this.wrist[k] - (k === 1 ? this.arms.palm[this.hand] : 0); h.swing = true; h.u = 0; }
    this.name = '';
  }
  /** Before the crawl's own plan: the hand is in the air, the other one bears. */
  before(dt: number) {
    if (!this.name) return;
    this.t = this.due === undefined ? this.t + dt : this.t + (this.hitAt - this.t) / (this.due + 1);
    if (this.t > this.hitAt + this.hold + (this.name === 'snap' ? 0.25 : 0.05)) return this.stop();
    const h = this.arms.hands[this.hand];
    if (h) (h.swing = true), (h.u = 0.4);
  }
  /** `turn`: how the hand is turned as last drawn. */
  write(p: Pose, i: Intent, turn: ArrayLike<number>) {
    if (!this.name) return;
    const { s, t, hitAt, hand } = this, u = t / hitAt, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), arm = s.upper + s.fore, back = ease(0, 0.55, u) * (1 - ease(0.55, 1, u)), go = ease(0.5, 1, u) * (1 - ease(hitAt + this.hold, hitAt + this.hold + 0.25, t));
    if (this.name === 'snap') {
      // The head goes up and back, then the whole front is thrown forward; with the shin between his teeth he shakes his head.
      const held = t > hitAt ? 1 - ease(this.hold * 0.7, this.hold, t - hitAt) : 0;
      p[P.belly] += -0.1 * back + 0.05 * go; p[P.chest] += -0.22 * back + 0.1 * go;
      p[P.head + 1] += -0.3 * back + 0.02 * go; p[P.head] = mix(p[P.head], 0.3 * held * Math.sin((t - hitAt) * 34), go); p[P.head + 2] = mix(p[P.head + 2], 0.25 * held * Math.sin((t - hitAt) * 34 + 1), go);
      return;
    }
    p[P.belly] -= 0.06 * Math.max(back, go); p[P.chest] -= 0.14 * Math.max(back, go);
    const o = P.arm[hand], sg = hand ? -1 : 1, root = this.arms.roots[hand] ?? this.from, grip = qrot([0, 0, 0], turn as never, s.grip[hand]);
    // Out to the side and up beside the head, then low and round onto her.
    const cock = [root[0] + (cs * sg * 0.5 + sn * 0.5) * arm, Math.max(root[1], this.from[1]) + 0.18 * arm, root[2] + (-sn * sg * 0.5 + cs * 0.5) * arm], a = ease(0, 0.5, u), b = u >= 1 ? 1 : ease(0.45, 1, u) ** 1.3;
    for (let k = 0; k < 3; k++) {
      const wide = [cs * sg, 0, -sn * sg][k] * 0.12 * arm * Math.sin(Math.PI * b);
      this.wrist[k] = p[o + A.hand + k] = mix(mix(this.from[k], cock[k], a), this.target[k] - grip[k], b) + wide;
    }
    p[o + A.reach] = 1; p[o + A.hold] *= 1 - ease(0, 0.4, u) * 0.75; p[P.curl + hand] = mix(0.05, 0.75, ease(hitAt - 0.02, hitAt + 0.08, t));
    p[o + A.elbowTo + 1] = 0.7;
  }
}
/** The faces' words (life/face.ts) for what hands and mouth do. */
export const mien: Record<string, string> = { clawL: 'claw', swoop: 'claw', swoopL: 'claw', seize: 'claw', thrust: 'claw', hammer: 'claw', gnaw: 'bite', grab: 'claw', snap: 'bite' };
