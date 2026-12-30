// The muscles and the matter: 16 rigid bodies, solved with small time steps on positions (extended position based dynamics,
// after Mueller, Macklin et al. 2020, "Detailed Rigid Body Simulation with Extended Position Based Dynamics"). Everything a
// muscle does is a spring with a largest torque, and springs solved this way cannot blow up, however strong they are.
//
// Three things hold a body: `muscle` turns it against its parent, `hold` keeps it at its planned place in the world (balance,
// feet on the ground), and gravity, contacts and hands pull at it. Undisturbed, the body rides exactly on the plan, because the
// plan's own acceleration is handed on; what is pushed out of place comes back at the pace of its muscle.
import { clamp, mix, qmul, qrot, type Vec } from './math';
import { B, closed, easy, grasp, limits, N, parentOf, type Skeleton } from './skeleton';
import type { World } from './world';

/** A pull from outside at a point of a body: a mouse, a hand, a jaw. `force` is the most it can do, newtons. */
export type Pull = { body: number; at: number[]; to: number[]; force: number; hz: number };
const q = [0, 0, 0, 1], n = [0, 0, 0];
export const self: [number, number, number][] = [
  // Pairs that must not pass through each other, share of their thickness.
  [5, 0, 0.75], [6, 0, 0.8], [8, 0, 0.75], [9, 0, 0.8], [5, 2, 0.75], [6, 2, 0.8], [8, 2, 0.75], [9, 2, 0.8], [5, 1, 0.75], [8, 1, 0.75], [6, 1, 0.8], [9, 1, 0.8], [11, 14, 0.8], [6, 3, 0.8], [9, 3, 0.8], [12, 15, 0.45],
];
/** Outer points of a body without the wide skirt around it. `from`: where the points are measured from, seen from the joint. */
export function flesh(s: Skeleton, b: number, points: ArrayLike<number>, from: number[] = [0, 0, 0]) {
  const o = Float64Array.from(points), thin = 2.2 * s.radius[11], leg = b === 10 || b === 13;
  if (s.radius[10] <= thin * 1.1 || (!leg && b > 1)) return o;
  const most = leg ? thin : s.radius[2] * 0.85, low = leg ? -s.thigh - from[1] : -1e9;
  for (let i = 0; i < o.length; i += 3) {
    const x = o[i] + from[0], z = o[i + 2] + from[2], k = Math.min(1, most / (Math.hypot(x, z) || 1));
    o[i] = x * k - from[0]; o[i + 1] = Math.max(o[i + 1], low); o[i + 2] = z * k - from[2];
  }
  return o;
}
/** How far a body moves before the points near the ground are looked for again, metres. */
const slack = 0.006;
export class Body {
  readonly X = new Float64Array(N * 3);
  readonly Q = new Float64Array(N * 4);
  readonly V = new Float64Array(N * 3);
  readonly W = new Float64Array(N * 3);
  /** The plan: centre and turn of every body, now, and how fast they move. */
  readonly TX = new Float64Array(N * 3);
  readonly TQ = new Float64Array(N * 4);
  readonly TV = new Float64Array(N * 3);
  readonly TW = new Float64Array(N * 3);
  /** Pace (Hz) and largest torque (N m) of each muscle, and its damping (1: comes back without a swing). */
  readonly muscle = new Float64Array(N).fill(5);
  readonly torque = new Float64Array(N);
  readonly damp = new Float64Array(N).fill(1);
  /** Pace of what holds a body at its place and turn in the world. 0: free. */
  readonly holdPlace = new Float64Array(N);
  readonly holdTurn = new Float64Array(N);
  /** Largest force (N) and torque of that hold. */
  readonly holdForce = new Float64Array(N);
  /** Share of its weight a body does not feel: carried by the plan. */
  readonly light = new Float64Array(N);
  /** Does the body touch the world? Feet that the plan stands on do not. */
  readonly solid = new Uint8Array(N).fill(1);
  readonly alive = new Uint8Array(N).fill(1);
  readonly im = new Float64Array(N);
  readonly iI = new Float64Array(N);
  /** Impulse taken from the ground and walls by each body in the last step (N s). */
  readonly touch = new Float64Array(N);
  pulls: Pull[] = [];
  /** Whoever stands close enough to be touched: trunks and heads never go through each other. */
  others: Body[] = [];
  substeps = 6;
  gravity = 9.81;
  friction = 0.75;
  /** Edges up to this far above a point lift it instead of holding it back: whoever crawls gets over them. */
  climb = 0;
  /** Loss of speed of the whole body, 1/s: flesh and cloth. */
  drag = 0.15;
  /** Loss of turning speed while something touches the ground, 1/s: bodies are bags, not wheels. */
  heavy = 5;
  /** Slack within which skin gives way before it counts as contact, metres. */
  give = 0.006;
  asleep = false;
  private still = 0;
  /** Sideways push that every body gets alike, m/s2: brings a fall to where the game wants it. */
  readonly guide = [0, 0, 0];
  private readonly Xp = new Float64Array(N * 3);
  private readonly Qp = new Float64Array(N * 4);
  private readonly rel = new Float64Array(N * 4);
  /** Joint seen from the parent's and from the own centre. */
  private readonly ra = new Float64Array(N * 3);
  private readonly rb = new Float64Array(N * 3);
  private readonly pointsOf: Float64Array[];
  private readonly full: Float64Array[];
  private readonly flesh: Float64Array[];
  /** What this body's joints allow now: a dead neck holds the head up no more, but does not fold either. */
  private readonly lim = limits.map(l => l.slice());
  /** How far a dead neck bends in any direction; the sides of `lim` alone would let it further out at the corners. */
  private cone = Infinity;
  /** Dead for a while: what still falls falls slowly, and nothing creeps on. */
  private spent = 0;
  /** How fast a dead body that lies may still move, heights per second (and three times that in radians): it sinks and rolls, it does not jump. */
  hush = Infinity;
  private limp = 0;
  /** Legs whose foot finds no hold, 0 to 1: a dead knee that points up falls. */
  readonly slips = [0, 0];
  /** Those of them that lie spread to the side: opening the hip would swing the foot up, so they fall by themselves. */
  readonly spread = [0, 0];
  /** Dead feet that stand on their toes and hold the shin up, 0 to 1: they slip. */
  readonly props = [0, 0];
  /** How far the head and arms of a living body slip on the ground, as the arms of a dead one do. */
  eases = 0;
  /** How flat the cloth was when the points of skin were last laid out. */
  private pressed = -1;
  private lying = 0;
  private readonly reach = new Float64Array(N);
  private readonly touching = new Uint8Array(N);
  /** How deep each part was in the ground when it was let go, metres: it comes out of there slowly. */
  private readonly sunk = new Float64Array(N);
  /** Let go while it lies on the ground: its clothes are laid out as in a stand then, and thrown out of there all at once it would hop. */
  sinks = false;
  private sinkIn() {
    this.sinks = false;
    const { X, world } = this;
    for (let b = 0; b < N; b++) {
      this.sunk[b] = 0;
      if (this.alive[b] && this.solid[b]) for (let i = 0; i < this.pointsOf[b].length; i += 3) {
        const r = this.arm(b, this.pointsOf[b], i, this.r);
        this.sunk[b] = Math.max(this.sunk[b], world.depth(n, X[b * 3] + r[0], X[b * 3 + 1] + r[1] + this.give, X[b * 3 + 2] + r[2], world.boxes.length > 0, 0));
      }
    }
  }
  /** How far each dead arm may roll beyond its sleeve, 0 to 1: only grows, or it would swing between lying and hanging. */
  readonly free = [0, 0];
  constructor(readonly s: Skeleton, readonly world: World) {
    this.away = Array.from(s.com, c => Math.hypot(c[0], c[1], c[2]) + 1e-9);
    this.pointsOf = s.points.map(p => Float64Array.from(p));
    this.full = s.points.map(p => Float64Array.from(p));
    // Under a wide skirt there is a leg: lying, only that carries weight, the cloth gives way.
    this.flesh = s.points.map((p, b) => flesh(s, b, p, s.com[b]));
    for (let b = 0; b < N; b++) {
      this.im[b] = 1 / s.mass[b];
      this.iI[b] = 1 / s.inertia[b];
      this.Q[b * 4 + 3] = this.TQ[b * 4 + 3] = 1;
      for (let i = 0; i < s.points[b].length; i += 3) this.reach[b] = Math.max(this.reach[b], Math.hypot(s.points[b][i], s.points[b][i + 1], s.points[b][i + 2]));
      if (b) for (let k = 0; k < 3; k++) { this.ra[b * 3 + k] = s.offset[b][k] - s.com[parentOf[b]][k]; this.rb[b * 3 + k] = -s.com[b][k]; }
    }
  }
  /**
   * 0 on its feet, 1 lying: cloth flattens, insteps lie down; `dead`: the neck comes to rest within `neck` radians.
   * `rest` 0 to 1, slowly: dead knees and hips open until no leg stays folded or drawn up, however it came down.
   */
  lie(k: number, dead: boolean, neck: number, rest: number, spent = 0) {
    this.spent = spent;
    this.limp = dead ? rest : 0;
    const to = k + (dead ? 2 + rest * 4 : 0) + 10 * this.spread[0] + 30 * this.spread[1];
    if (Math.abs(to - this.lying) < 1e-3 && !dead) return;
    this.lying = to;
    if (k !== this.pressed) {
      this.pressed = k;
      for (const b of [0, 1, 10, 13]) if (this.full[b]) { this.wide[b] = Infinity; for (let i = 0; i < this.full[b].length; i++) this.pointsOf[b][i] = this.full[b][i] + (this.flesh[b][i] - this.full[b][i]) * k; }
    }
    for (const l of [10, 13]) { const c = l === 10 ? 2 : 3; this.lim[l][0] = mix(limits[l][0], -0.7, rest * (1 - this.spread[l === 10 ? 0 : 1])); this.lim[l][c] = mix(limits[l][c], l === 10 ? -1.6 : 1.6, rest); for (const [i, most] of [[4, -1.3], [5, 1.3]]) this.lim[l][i] = mix(limits[l][i], most, rest); this.lim[l + 1][1] = mix(limits[l + 1][1], 1.6, rest); }
    // A limp trunk lies flat: it does not stay arched like a bridge between chest and thigh.
    const arch = 0.25;
    for (const t of [1, 2]) for (const [i, most] of [[0, arch], [2, arch], [3, arch]]) this.lim[t][i] = mix(limits[t][i], Math.sign(limits[t][i]) * Math.min(most, Math.abs(limits[t][i])), rest);
    // Feet drop: a dead one does not lie propped on its toes.
    // A dead arm rolls no further than its sleeve bears, unless its hand would hang in the air.
    if (dead) for (const b of B.arm) for (const i of [4, 5]) this.lim[b][i] = mix(limits[b][i], easy[b][i] * 0.88, k * (1 - this.free[b === 4 ? 0 : 1]));
    // No muscle holds a dead arm back from lying across the chest.
    if (dead) { this.lim[4][2] = Math.min(this.lim[4][2], limits[4][2] - 0.3 * k); this.lim[7][3] = Math.max(this.lim[7][3], limits[7][3] + 0.3 * k); }
    for (const f of [12, 15]) { this.lim[f][1] = limits[f][1] + 0.4 * k; this.lim[f][0] = mix(limits[f][0], 0.15, rest); }
    this.cone = dead ? mix(1.4, 0.6, k) : Infinity;
    for (let i = 0; i < 6; i++) this.lim[3][i] = dead ? limits[3][i] + (Math.sign(limits[3][i]) * Math.min(Math.abs(limits[3][i]), i < 4 ? neck : neck * 1.9) - limits[3][i]) * k : limits[3][i];
    if (dead && rest > 0) this.follow();
  }
  /**
   * Limits that close on a dead body follow it down, they never push: it stays as far out as it lies and cannot go back.
   */
  private follow() {
    for (const b of [1, 2, 4, 7, 10, 12, 13, 15]) {
      const m = this.lim[b], own = this.bend(b);
      for (let c = 0; c < 3; c++) {
        const spare = c === 2 && (b === 4 || b === 7) ? -0.015 : 0.15;
        if (own[c] - spare < m[c * 2]) m[c * 2] = Math.max(limits[b][c * 2], own[c] - spare);
        if (own[c] + spare > m[c * 2 + 1]) m[c * 2 + 1] = Math.min(Math.max(limits[b][c * 2 + 1], m[c * 2 + 1]), own[c] + spare);
      }
    }
  }
  /** A knee that opens no further than to `bend`; an elbow (bends the other way) that folds no further. */
  stiffen(b: number, bend: number, most?: number) {
    this.lim[b][0] = Math.max(limits[b][0], bend); if (most !== undefined) this.lim[b][1] = Math.min(limits[b][1], most);
  }
  /** Whether hand i is on a stick. */
  hold(i: number, stick: boolean) {
    this.lim[B.hand[i]] = stick ? grasp[i] : limits[B.hand[i]];
  }
  /** Put the body exactly on the plan. */
  settle() {
    this.X.set(this.TX); this.Q.set(this.TQ); this.V.set(this.TV); this.W.set(this.TW);
  }
  /** Take a limb off: it and all beyond stop to exist. */
  remove(b: number) {
    for (let i = b; i < N; i++) {
      let p = i;
      while (p > b) p = parentOf[p];
      if (p === b) this.alive[i] = 0;
    }
  }
  /** A blow: newton seconds at a point of the world. Part of it goes through the bones to the neighbours at once. */
  hit(b: number, at: Vec, impulse: Vec, spread = 0.5) {
    this.asleep = false;
    const give = (i: number, share: number) => {
      if (i < 0 || !this.alive[i]) return;
      const o = i * 3, jx = impulse[0] * share, jy = impulse[1] * share, jz = impulse[2] * share, rx = at[0] - this.X[o], ry = at[1] - this.X[o + 1], rz = at[2] - this.X[o + 2];
      this.V[o] += jx * this.im[i]; this.V[o + 1] += jy * this.im[i]; this.V[o + 2] += jz * this.im[i];
      if (i !== b) return;
      this.W[o] += (ry * jz - rz * jy) * this.iI[i]; this.W[o + 1] += (rz * jx - rx * jz) * this.iI[i]; this.W[o + 2] += (rx * jy - ry * jx) * this.iI[i];
    };
    give(b, 1 - spread);
    const near = [parentOf[b], ...parentOf.flatMap((p, i) => (p === b ? [i] : []))].filter(i => i >= 0 && this.alive[i]);
    const sum = near.reduce((a, i) => a + this.s.mass[i], 0) || 1;
    for (const i of near) give(i, (spread * this.s.mass[i]) / sum);
  }
  /** Turn body b by the small angle (x y z), as far as it is free. */
  private turn(b: number, x: number, y: number, z: number, Q = this.Q) {
    const o = b * 4, a = Q[o], c = Q[o + 1], d = Q[o + 2], w = Q[o + 3];
    const nx = a + 0.5 * (x * w + y * d - z * c), ny = c + 0.5 * (y * w + z * a - x * d), nz = d + 0.5 * (z * w + x * c - y * a), nw = w - 0.5 * (x * a + y * c + z * d);
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    Q[o] = nx * l; Q[o + 1] = ny * l; Q[o + 2] = nz * l; Q[o + 3] = nw * l;
  }
  step(dt: number) {
    if (this.asleep) return;
    const { X, Q, V, W, Xp, Qp, TX, TQ, TV, TW, im, iI, s, alive, rel, ra, rb } = this;
    const steps = this.substeps, h = dt / steps, h2 = h * h, near = this.world.boxes.length > 0 && this.world.crowded(X[0], X[1], X[2], s.height);
    this.touch.fill(0);
    if (this.sinks) this.sinkIn();
    for (let b = 1; b < N; b++) {
      // Planned turn against the parent.
      const p = parentOf[b] * 4, o = b * 4, ax = -TQ[p], ay = -TQ[p + 1], az = -TQ[p + 2], aw = TQ[p + 3], bx = TQ[o], by = TQ[o + 1], bz = TQ[o + 2], bw = TQ[o + 3];
      rel[o] = aw * bx + ax * bw + ay * bz - az * by; rel[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
      rel[o + 2] = aw * bz + ax * by - ay * bx + az * bw; rel[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
    }
    for (let step = 0; step < steps; step++) {
      // How long until the end of the tick, where the plan is.
      const left = (steps - 1 - step) * h;
      this.touching.fill(0);
      for (let b = 0; b < N; b++) {
        if (!alive[b]) continue;
        const o = b * 3, r = b * 4, slow = 1 - this.drag * h;
        V[o] = V[o] * slow + this.guide[0] * h; V[o + 2] = V[o + 2] * slow + this.guide[2] * h;
        V[o + 1] = V[o + 1] * slow + (this.guide[1] - this.gravity * (1 - this.light[b])) * h;
        for (let k = 0; k < 3; k++) { Xp[o + k] = X[o + k]; X[o + k] += V[o + k] * h; }
        Qp[r] = Q[r]; Qp[r + 1] = Q[r + 1]; Qp[r + 2] = Q[r + 2]; Qp[r + 3] = Q[r + 3];
        this.turn(b, W[o] * h, W[o + 1] * h, W[o + 2] * h);
      }
      // Muscles and holds.
      for (let b = 0; b < N; b++) {
        if (!alive[b]) continue;
        const r = b * 4, o = b * 3, pace = this.holdTurn[b];
        if (pace > 0) {
          // Where the plan is within the tick.
          const tx = TQ[r], ty = TQ[r + 1], tz = TQ[r + 2], tw = TQ[r + 3], bx = -Q[r], by = -Q[r + 1], bz = -Q[r + 2], bw = Q[r + 3];
          let ex = tw * bx + tx * bw + ty * bz - tz * by, ey = tw * by - tx * bz + ty * bw + tz * bx, ez = tw * bz + tx * by - ty * bx + tz * bw;
          const k2 = tw * bw - tx * bx - ty * by - tz * bz < 0 ? -2 : 2;
          ex = ex * k2 - TW[o] * left; ey = ey * k2 - TW[o + 1] * left; ez = ez * k2 - TW[o + 2] * left;
          const w = 6.2832 * pace, k = 1 / (1 + 1 / (w * w * h2));
          this.turn(b, ex * k, ey * k, ez * k);
        }
        if (this.holdPlace[b] > 0) {
          const w = 6.2832 * this.holdPlace[b], most = this.holdForce[b] * h2 * im[b], k = 1 / (1 + 1 / (w * w * h2));
          let dx = (TX[o] - TV[o] * left - X[o]) * k, dy = (TX[o + 1] - TV[o + 1] * left - X[o + 1]) * k, dz = (TX[o + 2] - TV[o + 2] * left - X[o + 2]) * k;
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (l > most) { dx *= most / l; dy *= most / l; dz *= most / l; }
          X[o] += dx; X[o + 1] += dy; X[o + 2] += dz;
        }
        if (!b) continue;
        const p = parentOf[b];
        const pr = p * 4, ia = iI[p], ib = iI[b], sum = ia + ib;
        const px = Q[pr], py = Q[pr + 1], pz = Q[pr + 2], pw = Q[pr + 3];
        if (this.muscle[b] > 0) {
          // error = parent * planned * inverse(own)
          const mx = rel[r], my = rel[r + 1], mz = rel[r + 2], mw = rel[r + 3];
          const tx = pw * mx + px * mw + py * mz - pz * my, ty = pw * my - px * mz + py * mw + pz * mx, tz = pw * mz + px * my - py * mx + pz * mw, tw = pw * mw - px * mx - py * my - pz * mz;
          const bx = -Q[r], by = -Q[r + 1], bz = -Q[r + 2], bw = Q[r + 3];
          let ex = tw * bx + tx * bw + ty * bz - tz * by, ey = tw * by - tx * bz + ty * bw + tz * bx, ez = tw * bz + tx * by - ty * bx + tz * bw;
          const ew = tw * bw - tx * bx - ty * by - tz * bz, w = 6.2832 * this.muscle[b], stiff = s.load[b] * w * w, most = this.torque[b] * h2;
          const lost = Math.sqrt(ex * ex + ey * ey + ez * ez), angle = 2 * Math.atan2(lost, Math.abs(ew)), g = lost > 1e-9 ? (angle / lost) * (ew < 0 ? -1 : 1) : 0;
          const pc = parentOf[b] * 3;
          ex = ex * g - (TW[o] - TW[pc]) * left; ey = ey * g - (TW[o + 1] - TW[pc + 1]) * left; ez = ez * g - (TW[o + 2] - TW[pc + 2]) * left;
          let k = 1 / (sum + 1 / (stiff * h2));
          const l = Math.sqrt(ex * ex + ey * ey + ez * ez) * k;
          if (l > most) k *= most / l;
          this.turn(p, -ex * k * ia, -ey * k * ia, -ez * k * ia);
          this.turn(b, ex * k * ib, ey * k * ib, ez * k * ib);
        }
        this.limit(b, p, ia, ib);
      }
      // Bones meet in their joints, from the trunk outwards.
      for (let b = 1; b < N; b++) if (alive[b]) this.join(b, parentOf[b], ra, rb);
      for (const pull of this.pulls) if (alive[pull.body]) this.pull(pull, h2);
      this.apart();
      if (this.cone < 1.4) this.offLegs(1.5 * h);
      for (const o of this.others) this.meet(o, h);
      this.contacts(h, near);
      // The ground pushes a heavy head, but breaks no neck.
      if (this.cone < 1.4 && alive[B.head]) { this.limit(B.head, B.chest, iI[B.chest], iI[B.head], 0.5); this.join(B.head, B.chest, ra, rb); }
      const ih = 1 / h;
      for (let b = 0; b < N; b++) {
        if (!alive[b]) continue;
        const o = b * 3, r = b * 4;
        V[o] = (X[o] - Xp[o]) * ih; V[o + 1] = (X[o + 1] - Xp[o + 1]) * ih; V[o + 2] = (X[o + 2] - Xp[o + 2]) * ih;
        const bx = -Qp[r], by = -Qp[r + 1], bz = -Qp[r + 2], bw = Qp[r + 3], ax = Q[r], ay = Q[r + 1], az = Q[r + 2], aw = Q[r + 3];
        const k = (aw * bw - ax * bx - ay * by - az * bz < 0 ? -2 : 2) * ih;
        W[o] = (aw * bx + ax * bw + ay * bz - az * by) * k; W[o + 1] = (aw * by - ax * bz + ay * bw + az * bx) * k; W[o + 2] = (aw * bz + ax * by - ay * bx + az * bw) * k;
        if (this.hush < Infinity) {
          // The push of a limit or of the ground moves a body at rest on, but it does not set it flying.
          const v = Math.sqrt(V[o] * V[o] + V[o + 1] * V[o + 1] + V[o + 2] * V[o + 2]), w = Math.sqrt(W[o] * W[o] + W[o + 1] * W[o + 1] + W[o + 2] * W[o + 2]), f = Math.min(1, (this.hush * this.s.height) / (v || 1)), g = Math.min(1, (this.hush * 3) / (w || 1));
          for (let k = 0; k < 3; k++) { V[o + k] *= f; W[o + k] *= g; }
          // Nor does its trunk get up again on that.
          if (b < 3 && this.hush < 2) V[o + 1] = Math.min(V[o + 1], 0.02 * this.s.height);
        }
        if (this.touching[b]) {
          const f = 1 - Math.min(0.5, this.heavy * h);
          W[o] *= f; W[o + 1] *= f; W[o + 2] *= f;
        }
      }
      if (this.spent > 0) {
        const f = Math.exp(-this.spent * h);
        for (let i = 0; i < V.length; i++) { V[i] *= f; W[i] *= f; }
      }
      // Damping: towards the speed of the plan, solved without overshoot.
      for (let b = 0; b < N; b++) {
        if (!alive[b]) continue;
        const o = b * 3;
        if (this.holdTurn[b] > 0) {
          const k = 1 - Math.exp(-2 * 6.2832 * this.holdTurn[b] * h);
          for (let i = 0; i < 3; i++) W[o + i] += (TW[o + i] - W[o + i]) * k;
        }
        if (this.holdPlace[b] > 0) {
          const k = (1 - Math.exp(-2 * 6.2832 * this.holdPlace[b] * h)), most = this.holdForce[b] * h * im[b];
          let dx = (TV[o] - V[o]) * k, dy = (TV[o + 1] - V[o + 1]) * k, dz = (TV[o + 2] - V[o + 2]) * k;
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (l > most) { dx *= most / l; dy *= most / l; dz *= most / l; }
          V[o] += dx; V[o + 1] += dy; V[o + 2] += dz;
        }
        if (!b) continue;
        const p = parentOf[b] * 3, ia = iI[parentOf[b]], ib = iI[b];
        const c = 2 * this.damp[b] * 6.2832 * Math.max(this.muscle[b], 0.35) * s.load[b], k = (1 - Math.exp(-c * h * (ia + ib))) / (ia + ib);
        for (let i = 0; i < 3; i++) {
          const d = (TW[o + i] - TW[p + i] - (W[o + i] - W[p + i])) * k;
          W[o + i] += d * ib; W[p + i] -= d * ia;
        }
      }
    }
    for (let b = 0; b < N; b++) this.sunk[b] = Math.max(0, this.sunk[b] - 0.3 * dt);
    this.rest(dt);
  }
  private readonly angles = [0, 0, 0];
  /** Bend about X and Z and turn about the bone of joint b, for any set of body turns. */
  bend(b: number, Q: Vec = this.Q, out: number[] = this.angles) {
    const p = parentOf[b] * 4, r = b * 4, ax = -Q[p], ay = -Q[p + 1], az = -Q[p + 2], aw = Q[p + 3], bx = Q[r], by = Q[r + 1], bz = Q[r + 2], bw = Q[r + 3];
    let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
    if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    // turn = swing * twist about Y
    const l = Math.sqrt(y * y + w * w);
    if (l < 1e-6) return (out[0] = Math.PI * x), (out[1] = Math.PI * z), (out[2] = 0), out;
    const ty = y / l, tw = w / l, sx = x * tw + z * ty, sz = z * tw - x * ty, m = Math.sqrt(sx * sx + sz * sz), k = m < 1e-9 ? 2 : (2 * Math.atan2(m, l)) / m;
    out[0] = sx * k; out[1] = sz * k; out[2] = 2 * Math.atan2(ty, tw);
    return out;
  }
  /** Turns body b of a drawn pose back to what its joint allows. */
  human(b: number, Q: Float64Array) {
    const a = this.bend(b, Q), m = this.lim[b], t = clamp(a[2], m[4], m[5]);
    let x = clamp(a[0], m[0], m[1]), z = clamp(a[1], m[2], m[3]);
    // What is drawn may go a little further than the body, no more.
    const c = this.cone + 0.08, far = Math.sqrt(x * x + z * z);
    if (b === B.head && far > c) { x *= c / far; z *= c / far; }
    if (x === a[0] && z === a[1] && t === a[2]) return;
    this.set(b, Q, x, z, t);
  }
  set(b: number, Q: Float64Array, x: number, z: number, t: number) {
    const e = Math.sqrt(x * x + z * z), k = e < 1e-9 ? 0.5 : Math.sin(e / 2) / e, sx = x * k, sz = z * k, sw = Math.cos(e / 2), ty = Math.sin(t / 2), tw = Math.cos(t / 2), p = parentOf[b] * 4, r = b * 4;
    q[0] = sx * tw - sz * ty; q[1] = sw * ty; q[2] = sz * tw + sx * ty; q[3] = sw * tw;
    qmul(Q.subarray(r, r + 4), Q.subarray(p, p + 4), q);
  }
  /** Turns hand b of a drawn pose to what its joint allows, at most `most` rad from `last`, which becomes what is drawn now. */
  wrist(b: number, Q: Float64Array, last: number[], most: number) {
    const a = this.bend(b, Q), m = this.lim[b], raw = [a[0], a[1], a[2]], x = clamp(raw[0], m[0], m[1]), z = clamp(raw[1], m[2], m[3]);
    // Beyond both ends of its roll it stays at the one it came from.
    let t = clamp(raw[2], m[4], m[5]);
    const over = raw[2] - (raw[2] > 0 ? 2 : -2) * Math.PI, past = Math.abs(raw[2] - t), other = clamp(over, m[4], m[5]);
    if (past > 0 && Math.abs(other - last[2]) < Math.abs(t - last[2]) && Math.abs(over - other) < past + 1) t = other;
    const dx = x - last[0], dz = z - last[1], dt = t - last[2], far = Math.hypot(dx, dz, dt), k = far > most ? most / far : 1;
    last[0] += dx * k; last[1] += dz * k; last[2] += dt * k;
    if (Math.abs(last[0] - raw[0]) + Math.abs(last[1] - raw[1]) + Math.abs(last[2] - raw[2]) < 1e-6) return;
    this.set(b, Q, last[0], last[1], last[2]);
  }
  private limit(b: number, p: number, ia: number, ib: number, firm = 0.35) {
    const a = this.bend(b), m = this.lim[b];
    let x = clamp(a[0], m[0], m[1]), z = clamp(a[1], m[2], m[3]);
    const t = clamp(a[2], m[4], m[5]);
    if (b === B.head && x * x + z * z > this.cone ** 2) { const c = this.cone / Math.sqrt(x * x + z * z); x *= c; z *= c; }
    if (x === a[0] && z === a[1] && t === a[2]) return;
    // The allowed turn nearest to this one; go there.
    const e = Math.sqrt(x * x + z * z), k = e < 1e-9 ? 0.5 : Math.sin(e / 2) / e, sx = x * k, sz = z * k, sw = Math.cos(e / 2), ty = Math.sin(t / 2), tw = Math.cos(t / 2);
    q[0] = sx * tw - sz * ty; q[1] = sw * ty; q[2] = sz * tw + sx * ty; q[3] = sw * tw;
    const Q = this.Q, pr = p * 4, r = b * 4;
    qmul(q, [Q[pr], Q[pr + 1], Q[pr + 2], Q[pr + 3]], q);
    const bx = -Q[r], by = -Q[r + 1], bz = -Q[r + 2], bw = Q[r + 3], sign = q[3] * bw - q[0] * bx - q[1] * by - q[2] * bz < 0 ? -2 : 2, g = (firm * sign) / (ia + ib);
    const ex = (q[3] * bx + q[0] * bw + q[1] * bz - q[2] * by) * g, ey = (q[3] * by - q[0] * bz + q[1] * bw + q[2] * bx) * g, ez = (q[3] * bz + q[0] * by - q[1] * bx + q[2] * bw) * g;
    this.turn(p, -ex * ia, -ey * ia, -ez * ia);
    this.turn(b, ex * ib, ey * ib, ez * ib);
  }
  private join(b: number, a: number, ra: Float64Array, rb: Float64Array) {
    const { X, Q, im, iI } = this, o = b * 3, oa = a * 3, r = b * 4, p = a * 4;
    // Arms of the joint in the world.
    let x = ra[o], y = ra[o + 1], z = ra[o + 2], qx = Q[p], qy = Q[p + 1], qz = Q[p + 2], qw = Q[p + 3];
    let tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    const ax = x + qw * tx + qy * tz - qz * ty, ay = y + qw * ty + qz * tx - qx * tz, az = z + qw * tz + qx * ty - qy * tx;
    x = rb[o]; y = rb[o + 1]; z = rb[o + 2]; qx = Q[r]; qy = Q[r + 1]; qz = Q[r + 2]; qw = Q[r + 3];
    tx = 2 * (qy * z - qz * y); ty = 2 * (qz * x - qx * z); tz = 2 * (qx * y - qy * x);
    const bx = x + qw * tx + qy * tz - qz * ty, by = y + qw * ty + qz * tx - qx * tz, bz = z + qw * tz + qx * ty - qy * tx;
    const cx = X[oa] + ax - X[o] - bx, cy = X[oa + 1] + ay - X[o + 1] - by, cz = X[oa + 2] + az - X[o + 2] - bz;
    // The exact impulse that closes the gap: K * j = c with K = (1/m) + arms.
    const m = im[a] + im[b], ia = iI[a], ib = iI[b];
    const xx = m + ia * (ay * ay + az * az) + ib * (by * by + bz * bz), yy = m + ia * (ax * ax + az * az) + ib * (bx * bx + bz * bz), zz = m + ia * (ax * ax + ay * ay) + ib * (bx * bx + by * by);
    const xy = -ia * ax * ay - ib * bx * by, xz = -ia * ax * az - ib * bx * bz, yz = -ia * ay * az - ib * by * bz;
    const c0 = yy * zz - yz * yz, c1 = xz * yz - xy * zz, c2 = xy * yz - xz * yy, det = 1 / (xx * c0 + xy * c1 + xz * c2);
    const jx = (c0 * cx + c1 * cy + c2 * cz) * det, jy = (c1 * cx + (xx * zz - xz * xz) * cy + (xy * xz - xx * yz) * cz) * det, jz = (c2 * cx + (xy * xz - xx * yz) * cy + (xx * yy - xy * xy) * cz) * det;
    X[o] += jx * im[b]; X[o + 1] += jy * im[b]; X[o + 2] += jz * im[b];
    X[oa] -= jx * im[a]; X[oa + 1] -= jy * im[a]; X[oa + 2] -= jz * im[a];
    this.turn(b, (by * jz - bz * jy) * ib, (bz * jx - bx * jz) * ib, (bx * jy - by * jx) * ib);
    this.turn(a, -(ay * jz - az * jy) * ia, -(az * jx - ax * jz) * ia, -(ax * jy - ay * jx) * ia);
  }
  private arm(b: number, at: Vec, i: number, out: number[]) {
    const r = b * 4, Q = this.Q, x = at[i], y = at[i + 1], z = at[i + 2], qx = Q[r], qy = Q[r + 1], qz = Q[r + 2], qw = Q[r + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = x + qw * tx + qy * tz - qz * ty; out[1] = y + qw * ty + qz * tx - qx * tz; out[2] = z + qw * tz + qx * ty - qy * tx;
    return out;
  }
  private push(b: number, r: Vec, jx: number, jy: number, jz: number) {
    const o = b * 3, m = this.im[b], i = this.iI[b];
    this.X[o] += jx * m; this.X[o + 1] += jy * m; this.X[o + 2] += jz * m;
    this.turn(b, (r[1] * jz - r[2] * jy) * i, (r[2] * jx - r[0] * jz) * i, (r[0] * jy - r[1] * jx) * i);
  }
  private readonly r = [0, 0, 0];
  private readonly before = [0, 0, 0];
  private pull(p: Pull, h2: number) {
    const o = p.body * 3, r = this.arm(p.body, p.at, 0, this.r), X = this.X;
    const cx = p.to[0] - X[o] - r[0], cy = p.to[1] - X[o + 1] - r[1], cz = p.to[2] - X[o + 2] - r[2], l = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (l < 1e-6) return;
    const w = 6.2832 * p.hz, m = this.im[p.body] + this.iI[p.body] * (r[0] * r[0] + r[1] * r[1] + r[2] * r[2]) * 0.67;
    const j = Math.min(p.force * h2, l / (m + 1 / (this.s.total * 0.5 * w * w * h2))) / l;
    this.push(p.body, r, cx * j, cy * j, cz * j);
  }
  /** Does this part lean on another part of the own body? */
  leans(b: number) {
    const { X } = this;
    return self.some(([a, c, k]) => (a === b || c === b) && this.alive[a] && this.alive[c] && Math.hypot(X[a * 3] - X[c * 3], X[a * 3 + 1] - X[c * 3 + 1], X[a * 3 + 2] - X[c * 3 + 2]) < 1.05 * k * (this.s.radius[a] + this.s.radius[c]));
  }
  /** How much further a wide belly keeps the arms off than its thickness says (`Aside.stout`). */
  stout = 0;
  /** Hands that somebody lays on the own body, 0 to 1 (repose.ts): the plan knows the clothes, these balls do not. */
  laid?: readonly number[];
  /** Hands stay out of the trunk, shins and shoes out of each other. */
  private apart() {
    const { X, im } = this;
    for (const [a, b, k] of self) {
      if (!this.alive[a] || !this.alive[b]) continue;
      const free = this.laid && b < 2 ? 1 - Math.max(a === B.hand[0] || a === B.fore[0] ? this.laid[0] : 0, a === B.hand[1] || a === B.fore[1] ? this.laid[1] : 0) : 1;
      const o = a * 3, p = b * 3, dx = X[o] - X[p], dy = X[o + 1] - X[p + 1], dz = X[o + 2] - X[p + 2], need = ((this.s.radius[a] + this.s.radius[b]) * k + (b < 2 ? this.stout : 0)) * free, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= need * need || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), j = ((need - d) * 0.12) / (d * (im[a] + im[b]));
      X[o] += dx * j * im[a]; X[o + 1] += dy * j * im[a]; X[o + 2] += dz * j * im[a];
      X[p] -= dx * j * im[b]; X[p + 1] -= dy * j * im[b]; X[p + 2] -= dz * j * im[b];
    }
  }
  /** Of each body its middle from its joint. */
  private readonly away: number[];
  /** A dead hand comes to lie on a leg or beside it, never in it, and its wrist neither. Only the hand gives way, by `most` metres at a time. */
  private offLegs(most: number) {
    const { X, Q, alive } = this, { radius, com, thigh, shin } = this.s, from = [0, 0, 0], bone = [0, 0, 0], wrist = [0, 0, 0];
    for (const a of B.hand) for (const l of B.leg) for (const p of [l, l + 1]) for (const end of [0, 1]) {
      if (!alive[a] || !alive[p] || !alive[p + 1]) continue;
      // Too far apart to touch, however both are turned.
      const wide = 0.8 * (radius[a] + radius[p]) + (p === l ? thigh : shin) + this.away[p] + this.away[a] + 1e-6, wx = X[a * 3] - X[p * 3], wy = X[a * 3 + 1] - X[p * 3 + 1], wz = X[a * 3 + 2] - X[p * 3 + 2];
      if (wx * wx + wy * wy + wz * wz > wide * wide) continue;
      const turn = Q.subarray(p * 4, p * 4 + 4);
      qrot(wrist, Q.subarray(a * 4, a * 4 + 4), com[a]);
      qrot(from, turn, com[p]); qrot(bone, turn, [0, p === l ? -thigh : -shin, 0]);
      const o = a * 3, u = p * 3, [ax, ay, az] = bone, ox = X[o] - X[u] + from[0] - end * wrist[0], oy = X[o + 1] - X[u + 1] + from[1] - end * wrist[1], oz = X[o + 2] - X[u + 2] + from[2] - end * wrist[2];
      const t = clamp((ox * ax + oy * ay + oz * az) / (ax * ax + ay * ay + az * az), 0, 1);
      const x = ox - ax * t, y = oy - ay * t, z = oz - az * t, d = Math.sqrt(x * x + y * y + z * z), need = 0.8 * (radius[a] + radius[p]);
      if (d >= need || d < 1e-6) continue;
      // Under the leg the ground holds it: out to the side then, square to the bone.
      if (y < 0.3 * d) {
        const l = Math.hypot(ax, az) || 1, sx = -az / l, sz = ax / l, off = sx * x + sz * z, k = Math.min(most, 0.25 * (need - Math.abs(off))) * (off < 0 ? -1 : 1);
        X[o] += sx * k; X[o + 2] += sz * k;
        continue;
      }
      const k = Math.min(most, 0.25 * (need - d)) / d;
      X[o] += x * k; X[o + 1] += y * k; X[o + 2] += z * k;
    }
  }
  /** Trunk and head as seven balls, each on the line between two bodies: a, b, share of b. */
  private static readonly balls: [number, number, number][] = [[0, 0, 0], [0, 1, 0.5], [1, 1, 0], [1, 2, 0.5], [2, 2, 0], [2, 3, 0.5], [3, 3, 0]];
  /** Out of another body, each by its share of the weight and never faster than two can be pushed apart. */
  private meet(o: Body, h: number) {
    const { X, s } = this, Y = o.X;
    if (Math.abs(X[3] - Y[3]) + Math.abs(X[5] - Y[5]) > s.height + o.s.height) return;
    const share = o.s.total / (s.total + o.s.total);
    for (const [a, b, k] of Body.balls) {
      if (!this.alive[a] || !this.alive[b]) continue;
      for (const [c, d, m] of Body.balls) {
        if (!o.alive[c] || !o.alive[d]) continue;
        const x = X[a * 3] + (X[b * 3] - X[a * 3]) * k - Y[c * 3] - (Y[d * 3] - Y[c * 3]) * m, y = X[a * 3 + 1] + (X[b * 3 + 1] - X[a * 3 + 1]) * k - Y[c * 3 + 1] - (Y[d * 3 + 1] - Y[c * 3 + 1]) * m, z = X[a * 3 + 2] + (X[b * 3 + 2] - X[a * 3 + 2]) * k - Y[c * 3 + 2] - (Y[d * 3 + 2] - Y[c * 3 + 2]) * m;
        const need = 0.8 * (s.radius[a] + (s.radius[b] - s.radius[a]) * k + o.s.radius[c] + (o.s.radius[d] - o.s.radius[c]) * m), l2 = x * x + y * y + z * z;
        if (l2 >= need * need || l2 < 1e-9) continue;
        const l = Math.sqrt(l2), out = Math.min((need - l) * Math.max(0.6, share), 2.5 * h) / l;
        // Standing on each other is no way out: mostly sideways.
        for (const i of a === b ? [a] : [a, b]) { X[i * 3] += x * out; X[i * 3 + 1] += y * out * 0.4; X[i * 3 + 2] += z * out; }
      }
    }
  }
  /** Points of each body that may touch the ground soon, how many, the place and turn at which that was noted, and how far its furthest point is out (Infinity: not noted). */
  private readonly close = Array.from({ length: N }, () => new Uint16Array(1024));
  private readonly nears = new Uint16Array(N);
  private readonly noted = new Float64Array(N * 7);
  private readonly wide = new Float64Array(N).fill(Infinity);
  /** At most this far has any point of b moved since then. */
  private moved(b: number) {
    const w = this.wide[b];
    if (w === Infinity) return w;
    const { X, Q, noted: M } = this, o = b * 3, r = b * 4, m = b * 7, x = X[o] - M[m], y = X[o + 1] - M[m + 1], z = X[o + 2] - M[m + 2], c = Q[r] * M[m + 3] + Q[r + 1] * M[m + 4] + Q[r + 2] * M[m + 5] + Q[r + 3] * M[m + 6];
    return Math.sqrt(x * x + y * y + z * z) + 2 * w * Math.sqrt(Math.max(0, 1 - c * c));
  }
  private mark(b: number, P: ArrayLike<number>) {
    const { X, Q, noted: M } = this, o = b * 3, r = b * 4, m = b * 7;
    for (let k = 0; k < 3; k++) M[m + k] = X[o + k];
    for (let k = 0; k < 4; k++) M[m + 3 + k] = Q[r + k];
    let most = 0;
    for (let i = 0; i < P.length; i += 3) most = Math.max(most, P[i] * P[i] + P[i + 1] * P[i + 1] + P[i + 2] * P[i + 2]);
    return Math.sqrt(most);
  }
  private contacts(h: number, near: boolean) {
    const { X, Q, Xp, Qp, r, before, world, sunk } = this, { flat } = world;
    for (let b = 0; b < N; b++) {
      if (!this.alive[b] || !this.solid[b]) continue;
      const give = this.give + sunk[b];
      const o = b * 3;
      // High over the ground: nothing of it can touch. Where the ground is not flat, a step of a third of a metre is allowed for.
      if (!near && X[o + 1] > this.reach[b] + (this.world.flat ? 0 : this.world.land(X[o], X[o + 2]) + 0.35)) continue;
      // A dead hand slips away: nobody lies propped up on his arm.
      const P = this.pointsOf[b], w4 = b * 4, grip = b === 3 ? 1 - 0.95 * this.eases : b < 4 ? 1 : 1 - 0.95 * (b < 10 ? Math.max(this.limp, this.eases) : Math.max(this.slips[b < 13 ? 0 : 1], this.props[b < 13 ? 0 : 1]));
      // Of the many points only those that can get to the ground before the body has moved on by `slack`; noted anew whenever it has or its skin has changed.
      let from = -1, all = near || sunk[b] > 0 || this.moved(b) > slack;
      const list = this.close[b], fresh = all && !near;
      if (fresh) { this.nears[b] = 0; this.wide[b] = this.mark(b, P); }
      const some = this.nears[b];
      for (let e = 0; ; e++) {
        const i = all ? (from += 3) - 2 : e < some ? list[e] : P.length;
        if (i >= P.length) break;
        from = i + 2;
        // `arm`, written out: this runs for every point of skin in every step, and most of them touch nothing.
        const px = P[i], py = P[i + 1], pz = P[i + 2], ux = Q[w4], uy = Q[w4 + 1], uz = Q[w4 + 2], uw = Q[w4 + 3];
        const sx1 = 2 * (uy * pz - uz * py), sy1 = 2 * (uz * px - ux * pz), sz1 = 2 * (ux * py - uy * px);
        const r0 = px + uw * sx1 + uy * sz1 - uz * sy1, r1 = py + uw * sy1 + uz * sx1 - ux * sz1, r2 = pz + uw * sz1 + ux * sy1 - uy * sx1;
        const x = X[o] + r0, y = X[o + 1] + r1 + give, z = X[o + 2] + r2;
        if (!near) {
          const over = y - (flat ? 0 : world.land(x, z));
          // Ground that rises by up to one and a half times the way counts in.
          if (fresh && over < 5 * slack) list[this.nears[b]++] = i;
          if (over >= 0) continue;
        }
        r[0] = r0; r[1] = r1; r[2] = r2;
        const deep = world.depth(n, x, y, z, near, this.climb);
        if (deep <= 0) continue;
        // Where this point was a moment ago.
        const vx = P[i], vy = P[i + 1], vz = P[i + 2], qx = Qp[w4], qy = Qp[w4 + 1], qz = Qp[w4 + 2], qw = Qp[w4 + 3];
        const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
        before[0] = Xp[o] + vx + qw * tx + qy * tz - qz * ty; before[1] = Xp[o + 1] + vy + qw * ty + qz * tx - qx * tz; before[2] = Xp[o + 2] + vz + qw * tz + qx * ty - qy * tx;
        const mx = x - before[0], my = y - give - before[1], mz = z - before[2], down = mx * n[0] + my * n[1] + mz * n[2];
        // Out as fast as it came in, plus a slow rise: a body that starts inside is not shot out.
        // Crawling onto an edge the rise is a speed, not a gain in every step, or the edge throws the hips up.
        // And not all the way at once: with a muscle pressing down each step would answer the one before too strongly, and what rests would tremble ever more.
        const c = Math.min((this.climb ? 1 : 0.65) * deep, (this.climb ? Math.max(0, 0.8 * h - down) : Math.max(0, -down) + 0.8 * h));
        const cx = r[1] * n[2] - r[2] * n[1], cy = r[2] * n[0] - r[0] * n[2], cz = r[0] * n[1] - r[1] * n[0];
        const j = c / (this.im[b] + this.iI[b] * (cx * cx + cy * cy + cz * cz));
        this.push(b, r, n[0] * j, n[1] * j, n[2] * j);
        // Only what stops it counts as speed. The rise out of the ground does not, or whatever rests lightly on it bounces, and the least difference grows with every bounce.
        const rise = this.climb ? 0 : (j * Math.max(0, c + Math.min(0, down))) / c;
        if (rise > 0) {
          const m = this.im[b], i = this.iI[b];
          Xp[o] += n[0] * rise * m; Xp[o + 1] += n[1] * rise * m; Xp[o + 2] += n[2] * rise * m;
          this.turn(b, cx * rise * i, cy * rise * i, cz * rise * i, Qp);
        }
        const sx = mx - down * n[0], sy = my - down * n[1], sz = mz - down * n[2], sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
        if (sl > 1e-9) {
          const m = this.im[b] + this.iI[b] * (r[0] * r[0] + r[1] * r[1] + r[2] * r[2]) * 0.67, f = Math.min(sl / m, this.friction * grip * j) / sl;
          this.push(b, r, -sx * f, -sy * f, -sz * f);
        }
        this.touch[b] += j / h;
        this.touching[b] = 1;
        // Pushed further than the note holds: all that follow are looked at, and next time it is made anew.
        if (!near && this.moved(b) > slack) { all = true; this.wide[b] = Infinity; }
      }
    }
  }
  /** Hand i touches with its fingers as they are drawn, closed by `curl`, and its arm with all the skin the eye sees. */
  finger(i: number, curl: number) {
    const b = B.hand[i], hand = this.s.hands[i], com = this.s.com[b];
    if (this.curled[i] < 0) for (const a of [B.arm[i], B.fore[i]]) { this.pointsOf[a] = flesh(this.s, a, this.s.shell[a]).map((x, k) => x - this.s.com[a][k % 3]); this.wide[a] = Infinity; }
    if (Math.abs(curl - this.curled[i]) < 0.01 || !hand.skin.length) return;
    this.curled[i] = curl;
    const P = closed(hand, curl).subarray(0, hand.few * 3);
    for (let k = 0; k < P.length; k++) P[k] -= com[k % 3];
    this.pointsOf[b] = P;
    this.wide[b] = Infinity;
  }
  private readonly curled = [-1, -1];
  /** Height of the skin of b over what is below it. */
  over(b: number, skin?: ArrayLike<number>) {
    const { X, Q } = this, o = b * 3, w4 = b * 4, P = skin ?? this.pointsOf[b], [cx, cy, cz] = skin ? this.s.com[b] : [0, 0, 0], ux = Q[w4], uy = Q[w4 + 1], uz = Q[w4 + 2], uw = Q[w4 + 3], ground = this.world.top(X[o], X[o + 2], X[o + 1]);
    let low = Infinity;
    // `arm`, written out: every point of a dead hand, in every tick.
    for (let i = 0; i < P.length; i += 3) { const px = P[i] - cx, py = P[i + 1] - cy, pz = P[i + 2] - cz, tx = 2 * (uy * pz - uz * py), ty = 2 * (uz * px - ux * pz), tz = 2 * (ux * py - uy * px); low = Math.min(low, X[o + 1] + (py + uw * ty + uz * tx - ux * tz) - ground); }
    return low;
  }
  /** Speed of its quickest part. */
  get fastest() {
    let most = 0;
    for (let o = 0; o < N * 3; o += 3) most = Math.max(most, Math.hypot(this.V[o], this.V[o + 1], this.V[o + 2]));
    return most;
  }
  /** A body that lies still for a while costs nothing and never trembles. */
  private rest(dt: number) {
    let fast = 0;
    for (let b = 0; b < N; b++) {
      if (!this.alive[b]) continue;
      const o = b * 3;
      let v = this.V[o] ** 2 + this.V[o + 1] ** 2 + this.V[o + 2] ** 2, w = this.W[o] ** 2 + this.W[o + 1] ** 2 + this.W[o + 2] ** 2;
      if (!(v < 900) || !(w < 3600)) {
        const k = Math.min(1, 30 / Math.sqrt(v || 1), 60 / Math.sqrt(w || 1));
        for (let i = 0; i < 3; i++) { this.V[o + i] *= k; this.W[o + i] *= k; }
        v = w = 900;
      }
      fast = Math.max(fast, v, w * 0.02);
    }
    // A dead body that only creeps and catches has come to rest: one catch does not start the wait again.
    this.still = fast < 0.0025 * (1 + this.spent * 0.25 + this.spent ** 2) && !this.pulls.length && this.holdPlace[0] === 0 ? this.still + dt : this.hush < 2 && this.spent > 2 ? Math.max(0, this.still - 3 * dt) : 0;
    if (this.still > (this.hush < 2 && this.spent > 2 ? 0.2 : 0.5)) {
      this.asleep = true;
      this.V.fill(0);
      this.W.fill(0);
    }
  }
  wake() {
    this.asleep = false;
    this.still = 0;
  }
  /** Largest gap in a joint, metres. */
  gap() {
    let most = 0;
    const a = [0, 0, 0], b = [0, 0, 0];
    for (let i = 1; i < N; i++) {
      if (!this.alive[i]) continue;
      this.arm(parentOf[i], this.ra, i * 3, a);
      this.arm(i, this.rb, i * 3, b);
      const o = i * 3, p = parentOf[i] * 3;
      most = Math.max(most, Math.hypot(this.X[p] + a[0] - this.X[o] - b[0], this.X[p + 1] + a[1] - this.X[o + 1] - b[1], this.X[p + 2] + a[2] - this.X[o + 2] - b[2]));
    }
    return most;
  }
  energy() {
    let e = 0;
    for (let b = 0; b < N; b++) if (this.alive[b]) {
      const o = b * 3;
      e += 0.5 * this.s.mass[b] * (this.V[o] ** 2 + this.V[o + 1] ** 2 + this.V[o + 2] ** 2) + 0.5 * this.s.inertia[b] * (this.W[o] ** 2 + this.W[o + 1] ** 2 + this.W[o + 2] ** 2) + this.s.mass[b] * this.gravity * this.X[o + 1];
    }
    return e;
  }
}
