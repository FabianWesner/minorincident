// How a tool with a handle is carried: low before the body with its head out to the right, or low beside the thigh in one hand. Over the
// shoulder the head of an axe hangs in the hair. The right arm goes by angles, as arms swing with the steps; the left hand follows the handle.
import { qbetween, qconj, qaxis, clamp, cross, ease, follow, mix, qbasis, qmul, qrel, qrot, qslerp, unit } from './math';
import { Solved, swingTwist } from './pose';
import { deep } from './surface';
import { B, limits, jointOf, parentOf, type Skeleton } from './skeleton';

/** The right arm: swing, out, twist, elbow, roll, wrist, cock (as `carry` in characters.ts), and how much of the swing with the steps is left: two hands on one handle hardly swing;
 * and how much higher it goes in a run, over the knees. */
export const low = { two: [0.93, -0.1, 0.5, 0.16, 1.32, -0.75, 0.52, 0.25, 0.2], long: [0.54, -0.1, 0.01, 0.67, 1.52, -0.68, 0.01, 0.25, 0.2], one: [0.44, 0.58, 0.22, 0.12, -0.36, 0.57, 0.9, 1, 0] };
/** Seconds in which the left hand comes to the handle, and lets go of it. */
const takes = 0.25, leaves = 0.12;
/** Radians in a second that a palm slides round the handle. */
const slides = 9;

const hull = [0, 1, 2, 3, 10, 11, 13, 14];
export class Grip {
  /** How far the left hand is on the handle, 0 to 1. */
  on = 0;
  private about = 0;
  /** The left arm against the chest, joint by joint, as it was a tick ago. */
  private readonly was = Array.from({ length: 3 }, () => [0, 0, 0, 1]);
  /** The left hand against the right one. */
  private readonly palm = [0, 0, 0, 1];
  constructor(private readonly s: Skeleton) {}
  private waiting = false;
  private previous?: { upper: number[]; fore: number[]; flex: number[]; points: number[][] };
  /** Follow the returning shaft at arm speed, with the fingers open until it is caught.
   * Work in world space so the steps include the travel of the shoulder itself. */
  follow(shown: Float64Array, place: number[][], dt: number, free: boolean, both: boolean, returning: boolean, released: boolean, swept: boolean, running: boolean, second: number, fingers: number[]) {
    const { s, previous } = this, turn = (b: number) => shown.subarray(4 * b, 4 * b + 4);
    const joint = (name: string) => place[s.joints.indexOf(name)];
    const add = (p: number[], q: Float64Array, v: number[]) => (qrot([0, 0, 0], q, v) as number[]).map((x, c) => x + p[c]);
    // The butt can pass behind the chest during the follow-through. A deep belly
    // blocks the way back across it. Keep the free forearm in front until the
    // handle comes round, then let the ordinary return take up the last span.
    if (!free || !both) this.waiting = false;
    const reach = s.upper + s.fore, front = s.belly[2];
    if (free && both && (released || this.waiting) && front > reach * 0.5) {
      const pad = s.grip[1].slice();
      pad[2] += second;
      const grip = add(joint('handR'), turn(9), pad), chest = joint('chest');
      const ahead = qrot([0, 0, 0], qconj([0, 0, 0, 1], turn(2)), grip.map((x, i) => x - chest[i]))[2];
      if (swept && ahead < 0) this.waiting = true;
      const open = this.waiting ? 1 - ease(front * 0.85, front * 1.18, ahead)
        : swept ? 1 - ease(0, front * 0.45, ahead) : 0;
      if (!open) this.waiting = false;
      else {
        const elbow = qrel([0, 0, 0, 1], turn(4), turn(5)), hand = qrel([0, 0, 0, 1], turn(5), turn(6));
        const spread = clamp((s.belly[0] - s.offset[4][0]) / s.upper, 0.1, 0.4);
        const arm = qmul([0, 0, 0, 1], turn(2), swingTwist([0, 0, 0, 1], -1.14, spread, -0.8));
        qslerp(turn(4), turn(4), arm, open);
        qmul(turn(5), turn(4), qslerp(elbow, elbow, qaxis([0, 0, 0, 1], 1, 0, 0, -0.86), open));
        qmul(turn(6), turn(5), qslerp(hand, hand, [0, 0, 0, 1], open));
        fingers[0] *= 1 - open;
      }
    }
    const upper = Array.from(turn(4)), fore = qrel([0, 0, 0, 1], upper, turn(5)) as number[], flex = qrel([0, 0, 0, 1], turn(5), turn(6)) as number[];
    const shoulder = joint('armL'), points = () => {
      const elbow = add(shoulder, turn(4), s.offset[5]), wrist = add(elbow, turn(5), s.offset[6]);
      return [elbow, wrist, add(wrist, turn(6), s.grip[0])];
    };
    const dist = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]));
    if (previous && free) {
      const before = previous.points, speed = [4.5, 4.8, 4.95], t = this.drawn ??= new Solved(s);
      if (both && returning) {
        const arc = 2 * Math.acos(Math.min(1, Math.abs(previous.flex.reduce((n, x, i) => n + x * flex[i], 0))));
        const want = points();
        if (arc > 18 * dt) qslerp(flex, previous.flex, flex, 18 * dt / arc);
        // First take the part of the turn that fits the available time.
        const put = (u: number) => {
          qslerp(turn(4), previous.upper, upper, u);
          qmul(turn(5), turn(4), qslerp([0, 0, 0, 1], previous.fore, fore, u));
          qmul(turn(6), turn(5), flex);
          return points().every((p, i) => dist(p, before[i]) <= speed[i] * dt);
        };
        if (!put(1) && !running) {
          let lo = 0, hi = 1;
          for (let k = 0; k < 8; k++) {
            const u = (lo + hi) / 2;
            if (put(u)) lo = u; else hi = u;
          }
          // In a run the shoulder itself may already travel faster. Let the arm
          // counter that motion instead of freezing it against the shoulder.
          put(Math.max(lo, Math.min(1, 0.06 / Math.max(...want.map((p, i) => dist(p, before[i]))))));
        }
        // Move a point along the arc about the shoulder, preserving elbow and wrist.
        const steer = (p: number[], target: number[], fraction: number) => {
          const way = (v: number[]) => unit(v.map((x, i) => x - shoulder[i]));
          const q = qbetween([0, 0, 0, 1], way(p), way(target));
          qslerp(q, [0, 0, 0, 1], q, fraction);
          const a = t.numbers(4, qrel([0, 0, 0, 1], turn(2), qmul(q, q, turn(4))), []);
          qmul(q, turn(2), swingTwist(q, a[0], a[1], a[2]));
          qmul(q, q, qconj([0, 0, 0, 1], turn(4)));
          for (let b = 4; b <= 6; b++) qmul(turn(b), q, turn(b));
        };
        if (arc > 18 * dt) steer(points()[2], want[2], 1);
        for (let k = 0; !running && k < 10; k++) {
          const now = points(), over = now.map((p, i) => 1 - speed[i] * dt / dist(p, before[i]));
          const most = Math.max(...over);
          if (most <= 0.001) break;
          const i = over.indexOf(most);
          steer(now[i], before[i], most);
        }
      }
      const pad = s.grip[1].slice();
      pad[2] += second;
      const grip = add(joint('handR'), turn(9), pad);
      // The released hand can be carried through a projecting belly by the chest
      // turning back. Swing at the shoulder, keeping the wrist and elbow bends.
      if (released || fingers[0] < 0.6) {
        const at = new Float64Array(48);
        for (const b of hull) at.set(joint(jointOf[b]), 3 * b);
        const body = { s, at, turn: shown };
        const inside = (wrist: number[]) => {
          let depth = -1;
          for (const y of [0, -0.045, -0.085]) {
            const p = add(wrist, turn(6), [0, y * s.height, 0]);
            for (const b of hull) depth = Math.max(depth, deep(body, b, p));
          }
          return depth;
        };
        const start = points(), depth = inside(start[1]), margin = 0.01 * s.height;
        if (depth > -margin) {
          const root = Array.from(turn(4)), mid = qrel([0, 0, 0, 1], root, turn(5));
          const [bend, spread, twist] = t.numbers(4, qrel([0, 0, 0, 1], turn(2), root), []);
          const best = shown.slice(16, 28);
          const forward = qrot([0, 0, 0], turn(2), [0, 0, 1]) as number[];
          let cost = Infinity;
          for (let n = 0; n <= 18; n++) {
            const radius = n * 0.05;
            for (let i = 0; i < (n ? 16 : 1); i++) {
              const angle = i * Math.PI / 8;
              const x = clamp(bend + radius * Math.sin(angle), limits[4][0], limits[4][1]);
              const z = clamp(spread + radius * Math.cos(angle), limits[4][2], limits[4][3]);
              qmul(turn(4), turn(2), swingTwist(turn(4), x, z, twist));
              qmul(turn(5), turn(4), mid);
              qmul(turn(6), turn(5), flex);
              const p = points(), d = inside(p[1]);
              const travel = Math.max(...p.map((v, j) => dist(v, before[j]) - dt * speed[j]), 0);
              // Lead past the front of the belly rather than tucking behind it
              // and having to cross it again as the free hand comes forward.
              const back = Math.max(0, forward.reduce((sum, x, k) => sum + x * (start[1][k] - p[1][k]), 0));
              const score = radius * 0.12 + Math.max(0, d + margin) + 55 * Math.max(0, d) + (running || !both ? 0.12 : 1.4) * travel + back + dist(p[2], before[2]) * 0.12;
              if (score < cost) { cost = score; best.set(shown.subarray(16, 28)); }
            }
            if (cost < radius * 0.12) break;
          }
          shown.set(best, 16);
        }
      }
      // The elbow can change course when the sleeve clears the belly. Follow
      // that final path, including the runner's forward speed in the budget.
      if (running && returning && both) {
        const elbow = qrel([0, 0, 0, 1], turn(4), turn(5)), arm = Array.from(turn(4));
        const fits = (u: number) => {
          qslerp(turn(4), previous.upper, arm, u);
          qmul(turn(5), turn(4), qslerp([0, 0, 0, 1], previous.fore, elbow, u));
          qmul(turn(6), turn(5), flex);
          return points().every((p, i) => dist(p, before[i]) <= dt * (i === 0 ? 6 : 6.5));
        };
        if (!fits(1)) {
          let lo = 0, hi = 1;
          for (let k = 0; k < 10; k++) {
            const u = (lo + hi) / 2;
            if (fits(u)) lo = u; else hi = u;
          }
          fits(lo);
        }
      }
      if (both) fingers[0] *= 1 - ease(0.012, 0.035, dist(grip, points()[2]));
    }
    this.previous = { upper: Array.from(turn(4)), fore: qrel(fore, turn(4), turn(5)) as number[], flex, points: points() };
  }
  private closed = false;
  private drawn?: Solved;

  /** The wrists follow the plan through separate muscles. Close the grip on the actual
   * handle after both have moved, including the distance from wrist to palm. */
  join(shown: Float64Array, pose: Solved, second: number, weight: number, carrying: boolean) {
    const { s } = this, t = this.drawn ??= new Solved(s), { Q, at } = t;
    const last = this.closed && weight > 0.9 ? qrel([0, 0, 0, 1], Q[5], Q[6]) : undefined;
    this.closed = weight > 0.9;
    t.sticks[0] = t.sticks[1] = true;
    const turn = (b: number) => shown.subarray(4 * b, 4 * b + 4);
    for (const b of [2, 4, 5, 6, 7, 8, 9]) {
      for (let c = 0; c < 4; c++) Q[b][c] = turn(b)[c];
      if (b !== 2) t.put(b, b === 4 ? pose.shoulder[0] : b === 7 ? pose.shoulder[1] : undefined);
    }
    const pad = s.grip[1].slice();
    pad[2] += second;
    const point = (b: number, v: number[]) => (o: number[]) => {
      qrot(o, Q[b], v);
      for (let c = 0; c < 3; c++) o[c] += at[b][c];
      return o;
    };
    const handle = point(9, pad), palm = point(6, s.grip[0]), goal = handle([0, 0, 0]);
    const length = s.upper + s.fore + Math.hypot(...s.grip[0]);
    const reach = () => Math.hypot(...goal.map((x, c) => x - at[4][c]));
    // On broad shoulders the collar leads the reach across the chest.
    const collar = pose.collar.slice(), j = s.joints.indexOf('clavicleL');
    if (j >= 0) {
      const advance = ease(0.9, 1.15, reach() / length) * 0.63 * weight;
      const pivot = s.bind[j].map((x, c) => x - s.bind[s.joints.indexOf('chest')][c]);
      collar[0] = qmul([0, 0, 0, 1], qaxis([0, 0, 0, 1], 0, 1, 0, -advance), collar[0]) as number[];
      const arm = qrot([0, 0, 0], collar[0], s.offset[4].map((x, c) => x - pivot[c]));
      t.put(4, arm.map((x, c) => x + pivot[c]));
    }
    // Only once the action has finished, bring an unreachable butt back with the right arm too.
    const far = reach();
    if (carrying && far > length + 0.01) {
      t.bend(7, goal.map((x, c) => mix(x, at[4][c], (far - length - 0.01) / far)), handle);
      for (let b = 7; b <= 9; b++) shown.set(Q[b], 4 * b);
      handle(goal);
    }
    t.bend(4, goal, palm, 24);
    // When the wrist can take two paths round the butt on the return, favour
    // the one it has already started, letting the elbow take the difference.
    if (last) {
      const now = qrel([0, 0, 0, 1], Q[5], Q[6]);
      const arc = 2 * Math.acos(Math.min(1, Math.abs(last[0] * now[0] + last[1] * now[1] + last[2] * now[2] + last[3] * now[3])));
      if (arc > 0.4) {
        const first = Q.slice(4, 7).map(q => q.slice());
        qmul(Q[6], Q[5], qslerp(now, last, now, 0.4 / arc));
        t.bend(4, goal, palm, 8);
        if (Math.hypot(...palm([0, 0, 0]).map((x, c) => x - goal[c])) > 0.01) {
          first.forEach((q, k) => { Q[4 + k] = q; });
          t.put(5); t.put(6);
        }
      }
    }
    for (let b = 4; b <= 6; b++) qslerp(turn(b), turn(b), Q[b], weight);
    const gap = Math.hypot(...palm([0, 0, 0]).map((x, c) => x - goal[c]));
    return { collar, gap };
  }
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
