// How a tool with a handle is carried: low before the body with its head out to the right, or low beside the thigh in one hand. Over the
// shoulder the head of an axe hangs in the hair. The right arm goes by angles, as arms swing with the steps; the left hand follows the handle.
import { clamp, cross, ease, follow, mix, qbasis, qmul, qrel, qrot, qslerp, unit } from './math';
import { Solved } from './pose';
import { B, parentOf, type Skeleton } from './skeleton';

/** The right arm: swing, out, twist, elbow, roll, wrist, cock (as `carry` in characters.ts), and how much of the swing with the steps is left: two hands on one handle hardly swing;
 * and how much higher it goes in a run, over the knees. */
export const low = { two: [0.93, -0.1, 0.5, 0.16, 1.32, -0.75, 0.52, 0.25, 0.2], long: [0.54, -0.1, 0.01, 0.67, 1.52, -0.68, 0.01, 0.25, 0.2], one: [0.44, 0.58, 0.22, 0.12, -0.36, 0.57, 0.9, 1, 0] };
/** Seconds in which the left hand comes to the handle, and lets go of it. */
const takes = 0.25, leaves = 0.12;
/** Radians in a second that a palm slides round the handle. */
const slides = 9;

export class Grip {
  /** How far the left hand is on the handle, 0 to 1. */
  on = 0;
  private about = 0;
  /** The left arm against the chest, joint by joint, as it was a tick ago. */
  private readonly was = Array.from({ length: 3 }, () => [0, 0, 0, 1]);
  /** The left hand against the right one. */
  private readonly palm = [0, 0, 0, 1];
  constructor(private readonly s: Skeleton) {}
  /** After the pose is solved. `wants`: nothing else needs the left hand; `held`: how far the action itself has laid it on the handle; `second`: its place along it, metres; `led`: a blow is on its way. */
  step(t: Solved, dt: number, wants: boolean, held: number, second: number, led: boolean) {
    this.on = Math.max(clamp(this.on + (wants ? dt / takes : -dt / leaves), 0, 1), wants ? held : 0);
    const { s, was, palm } = this, arm = B.arm[0], h = B.hand[0], right = t.Q[B.hand[1]], chest = t.Q[B.chest];
    const keep = () => { for (let k = 0; k < 3; k++) qrel(was[k], t.Q[parentOf[arm + k]], t.Q[arm + k]); qrel(palm, right, t.Q[h]); };
    // Up to the hit the action leads both hands.
    if (!this.on || (led && held >= 1)) { this.about = 0; return keep(); }
    const d = qrot([0, 0, 0], right, [0, 0, 1]), at = qrot([0, 0, 0], right, s.grip[1]).map((x, c) => x + t.at[B.hand[1]][c] + d[c] * second), before = qmul([0, 0, 0, 1], chest, was[0]);
    // The elbow sinks from where it was.
    const down = qrot([0, 0, 0], chest, unit([0.55, -1, -0.35])), last = qrot([0, 0, 0], before, [0, -1, 0]), side = down.map((x, c) => mix(last[c], x, follow(5, dt))), from = t.at[arm];
    // The palm as the forearm brings it, turned about the handle until thumb and handle are one line; round the handle it slides no faster than a hand does.
    const back = [0, 1, 2].map(c => from[c] + last[c] * s.upper - at[c]), x = unit(cross([0, 0, 0], unit(back), d)), turn = qbasis([0, 0, 0, 1], x, cross([0, 0, 0], d, x), d);
    const then = qmul([0, 0, 0, 1], right, palm), far = 2 * Math.acos(Math.min(1, Math.abs(then[0] * turn[0] + then[1] * turn[1] + then[2] * turn[2] + then[3] * turn[3])));
    if (far > slides * dt) qslerp(turn, then, turn, (slides * dt) / far);
    const pad = qrot([0, 0, 0], turn, s.grip[0]);
    const goal = at.map((n, c) => n - pad[c]), much = Math.max(held, ease(0, 1, this.on)), about = this.about, arms = [0, 1, 2].map(k => t.Q[arm + k].slice());
    this.about = t.bring(0, goal, turn, side, about, much, before);
    // Where the joints end, the elbow stays as it is: further down the arm would have to turn over, and the hand come off for it.
    if (much === 1 && Math.hypot(...goal.map((x, c) => x - t.at[h][c])) > 0.01) {
      arms.forEach((q, k) => q.forEach((x, c) => (t.Q[arm + k][c] = x)));
      this.about = t.bring(0, goal, turn, last, about, much, before);
    }
    keep();
  }
}
