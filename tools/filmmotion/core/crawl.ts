// Without a leg nobody walks: the arms pull. Each hand stays where it was put until the body has passed it, then reaches ahead.
import { clamp, ease, follow, mix, qbasis, qrot, type Vec } from './math';
import { flatHand } from './down';
import type { Intent } from './gait';
import { clear, A, L, P, type Pose } from './pose';
import { B, type Skeleton } from './skeleton';
import type { World } from './world';

type Hand = { at: number[]; from: number[]; to: number[]; u: number; swing: boolean };
export class Crawl {
  readonly hands: Hand[] = [0, 1].map(() => ({ at: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0], u: 1, swing: false }));
  private t = 0;
  private since = 0;
  private base = 0;
  private roll = 0;
  /** A whole leg pushes: the foot is set beside the hip, stays there and is left behind. */
  readonly feet: Hand[] = [0, 1].map(() => ({ at: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0], u: 1, swing: false }));
  /** 1 while it pulls with all its might, 0 while a hand reaches ahead. */
  heave = 0;
  /** Seconds a hand waits for the other one to lie on the ground. */
  private waits = 0;
  /** 0: a limb that bears is stretched out, the body has to wait for the next one. */
  slack = 1;
  /** How steeply the chest is held up, as last drawn. */
  chest = 0;
  /** Wide shoulders on short arms: 0 none, 1 clearly. */
  readonly short: number;
  /** Shoulders sink until the arms reach the ground with a bend left (short arms, big bellies) and the chest is up just as far as the neck needs to look ahead. */
  private sink = 0.1;
  /** Shoulders, hip joints and the middle of the hip as last drawn: only they know what a limb can reach. The joint of a cut limb stays where it was. */
  readonly roots: number[][] = [];
  /** How far each wrist as last drawn is above where it is over a flat palm: folded under the shoulder the arm tips the palm up onto its edge, and it must let go before it is torn off. */
  readonly tipped = [0, 0];
  /** Height of each wrist as last drawn: the arm comes up behind its plan, and waits below a step rather than reach into it. */
  readonly high = [0, 0];
  /** Each ankle as last drawn, and how long a foot that has landed has waited for it: it comes up behind its plan as well. */
  readonly ankles: number[][] = [];
  private readonly comes = [0, 0];
  /** How high wrist and ankle are when palm or the inner edge of the foot lie on the ground. */
  readonly palm: number[];
  private readonly edge: number[];
  /** How far the open hand reaches from the wrist. */
  private readonly wide: number[];
  constructor(readonly s: Skeleton, readonly world: World, readonly seed: number) {
    this.short = ease(0.46, 0.48, s.at[B.arm[0]][0] / (s.upper + s.fore));
    const low = (b: number, q: Vec) => {
      let y = 0;
      for (let k = 0; k < s.points[b].length; k += 3) y = Math.min(y, qrot([0, 0, 0], q, [s.points[b][k], s.points[b][k + 1], s.points[b][k + 2]])[1]);
      return -y;
    };
    this.palm = [0, 1].map(a => low(B.hand[a], flatHand([0, 0, 0, 1], a, 0)));
    this.wide = B.hand.map(b => Math.max(...s.points[b].map((v, k) => (k % 3 === 1 ? -v - s.com[b][1] : 0))));
    this.edge = [0, 1].map(a => low(B.foot[a], this.pressed([0, 0, 0, 1], a, 0)));
  }
  /** A big belly already lifts the chest: 0 none, 1 as much as the trunk is long. */
  private round() { const { s } = this; return clamp((s.belly[2] - 0.8 * s.radius[2]) / (s.at[2][1] - s.at[0][1]), 0, 1); }
  /** Low, on the forearms: with a raised chest it would sit on its hip and spin. */
  private trunk(p: Pose, breath: number, sink: number) {
    const { s } = this;
    p[P.hip + 1] = Math.max(0.045, -Math.min(...s.points[0].filter((_, k) => k % 3 === 2)) * 0.62); p[P.pitch] = 1.5;
    const round = this.round();
// Chest up, so that the neck gets the face forward. A big belly already props it up: with more his arms would not reach.
    const [low, high] = s.rocks ? [-0.1 + 0.13 * round, -0.12 + 0.1 * round] : [-0.3 + 0.13 * round, -0.35 + 0.1 * round];
    p[P.belly] = low + 0.02 * breath + 0.5 * sink; p[P.chest] = high + 0.02 * breath + 0.5 * sink;
  }
  /** A foot on its inner edge, toes out, the sole to the back. */
  private pressed(o: Vec, a: number, yaw: number) {
    const sg = a ? -1 : 1, z = [Math.cos(yaw) * sg, 0, -Math.sin(yaw) * sg], y = [Math.sin(yaw), 0, Math.cos(yaw)];
    return qbasis(o, [0, sg, 0], y, z);
  }
  private ahead(a: number, i: Intent, far: number, o: number[]) {
    const { s } = this, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), x = (a ? -1 : 1) * Math.abs(s.offset[4][0]) * 1.25, z = s.at[2][1] - s.at[0][1] + far * (s.upper + s.fore);
    o[0] = i.x + cs * x + sn * z; o[2] = i.z - sn * x + cs * z;
    this.within(o, this.roots[a], 0.93 * (s.upper + s.fore), i, this.palm[a], this.wide[a], s.radius[B.fore[a]]);
    return o;
  }
  /** Puts a place on the ground, no further from the root of the limb than it can reach. */
  private within(o: number[], root: number[] | undefined, long: number, i: Intent, up: number, wide: number, thick = 0) {
    const base = this.world.top(i.x, i.z) + 0.3;
    o[1] = this.world.top(o[0], o[2], base);
    if (!root) return;
    const dx = o[0] - root[0], dz = o[2] - root[2], dy = o[1] + up - root[1], far = Math.sqrt(Math.max(0.09 * long * long, long * long - dy * dy)), l = Math.hypot(dx, dz);
    let k = Math.min(l, far);
    const at = (r: number) => this.world.top(root[0] + (dx / l) * r, root[2] + (dz / l) * r, base);
    if (this.world.boxes.length && l > 1e-4) {
      // Not close under an edge, there the limb would cut the corner: rather on the edge, or well away from it.
      const step = 0.05 * long, low = at(k);
      for (let r = k; r > k - 0.45 * long && r > 0; r -= step)
        if (at(r) > low + 0.03) { k = r - 0.5 * wide > 0.3 * long ? r - 0.5 * wide : Math.min(far, r + 0.45 * long); break; }
      // Down over an edge: the limb goes straight from its root to its end, and where that would cut the corner the end stays up on the edge.
      const end = at(k) + up;
      for (let r = step; thick > 0 && r < k; r += step / 2) {
        const over = at(r) + thick - mix(root[1], end, r / k);
        if (over <= 0 || at(r) <= at(k) + 0.03) continue;
        let edge = r;
        while (edge < k && at(edge) > at(k) + 0.03) edge += step / 4;
        k = edge - 0.5 * wide > 0.2 * long ? edge - 0.5 * wide : far;
        break;
      }
      // Never half on the edge: all of the hand below it, or on top.
      for (let r = k; thick > 0 && r > k - 0.5 * wide && r > 0; r -= 0.1 * wide)
        if (at(r) > at(k) + 0.03) { k = r + 0.55 * wide <= far ? r + 0.55 * wide : r - 0.1 * wide; break; }
      // Nor with the fingers on a step and the palm in front of it: on top if the arm gets there, or else far enough back: clear of where `under` looks, or it flies up over the step and drops in front of it.
      for (let r = k; thick > 0 && r < k + 1.15 * wide; r += 0.1 * wide)
        if (at(r) > at(k) + 0.03) { k = r + 0.45 * wide <= far || r - 1.15 * wide < 0.2 * long ? Math.min(far, r + 0.45 * wide) : r - 1.15 * wide; break; }
    } else if (l <= far) return;
    o[0] = root[0] + (dx / l) * k; o[2] = root[2] + (dz / l) * k;
    o[1] = this.world.top(o[0], o[2], base);
  }
  /** The highest ground anywhere under an open hand. */
  private under(at: number[], wide: number, sn: number, cs: number) {
    let y = -Infinity;
    for (const d of this.world.boxes.length ? [-0.4, 0, 0.5, 1] : [0]) y = Math.max(y, this.world.top(at[0] + sn * d * wide, at[2] + cs * d * wide, at[1] + 0.3));
    return y;
  }
  /** How far a limb is stretched: 1 is all of it. */
  private stretch(at: number[], root: number[] | undefined, long: number, up: number) {
    return root ? Math.hypot(at[0] - root[0], at[1] + up - root[1], at[2] - root[2]) / long : 0;
  }
  private lift(a: number) {
    const h = this.hands[a];
    h.swing = true; h.u = 0; h.from = h.at.slice();
  }
  start(i: Intent) {
    this.roots.length = 0; this.sink = (this.s.rocks ? 0.1 : 0.05) + 0.5 * this.round(); this.since = 0; this.base = this.world.top(i.x, i.z);
    this.hands.forEach((h, a) => (this.ahead(a, i, a ? 0.55 : 0.2, h.at), (h.swing = false)));
    this.feet.forEach((f, a) => {
      const x = (a ? -1 : 1) * this.s.hipSide * 1.3, z = -0.85 * (this.s.thigh + this.s.shin);
      f.at = [i.x + Math.cos(i.yaw) * x + Math.sin(i.yaw) * z, 0, i.z - Math.sin(i.yaw) * x + Math.cos(i.yaw) * z];
      f.at[1] = this.world.top(f.at[0], f.at[2], this.world.top(i.x, i.z) + 0.3); f.swing = false;
    });
    this.heave = 0;
  }
  update(dt: number, i: Intent, p: Pose, alive: ArrayLike<number>) {
    const { s, hands } = this, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), arm = s.upper + s.fore, trunk = s.at[2][1] - s.at[0][1], speed = Math.hypot(i.vx, i.vz);
    this.t += dt; this.since += dt;
    const along = (h: Hand) => (h.at[0] - i.x) * sn + (h.at[2] - i.z) * cs - trunk, beside = (h: Hand) => (h.at[0] - i.x) * cs - (h.at[2] - i.z) * sn, has = [0, 1].map(a => alive[B.hand[a]] > 0);
    let next = -1, need = 0.02;
    // Without hands it wriggles along.
    this.slack = has[0] || has[1] ? 1 : 0.92;
    for (const a of [0, 1]) {
      const h = hands[a];
      if (h.swing) {
        // Reaches ahead of where the body will be.
        // It hurries when the other one holds with an arm stretched to its end.
        const hurry = has[1 - a] && !hands[1 - a].swing && ((this.world.boxes.length && this.tipped[1 - a] > 0.02 * arm) || this.stretch(hands[1 - a].at, this.roots[1 - a], arm, this.palm[1 - a]) > 1) ? 2 : 1;
        h.u = Math.min(1, h.u + (hurry * dt) / clamp((0.42 * arm) / (speed + 0.35), 0.2, 0.5));
        const last = h.u > 0.6 ? h.to.slice() : undefined;
        this.ahead(a, i, 0.86, h.to);
        // About to land it no longer changes between the top of an edge and the ground below it.
        if (last && Math.abs(last[1] - h.to[1]) > 0.03) for (let c = 0; c < 3; c++) h.to[c] = last[c];
        const k = ease(0, 1, h.u);
        const was = h.at.slice();
        for (let c = 0; c < 3; c++) h.at[c] = mix(h.from[c], h.to[c], k);
        const floor = this.under(h.at, this.wide[a], sn, cs);
        h.at[1] = Math.max(h.at[1], floor) + Math.sin(Math.PI * h.u) * 0.22 * arm;
        if (h.u >= 1) h.swing = false;
        // Up a step: first up beside it, then over it, or the arm goes through its corner.
        if (this.world.boxes.length) {
          const x = h.at[0] - was[0], z = h.at[2] - was[2], far = Math.hypot(x, z);
          h.at[1] = clamp(Math.max(h.at[1], floor + Math.min(0.4 * arm, 0.6 * far)), was[1] - 0.2 * arm * 60 * dt, was[1] + 0.15 * arm * 60 * dt);
          const go = floor + Math.min(0.3 * arm, 0.45 * far) > h.at[1] + 0.01 ? 0 : Math.min(1, ((this.high[a] < floor + this.palm[a] ? 0.06 : 0.18) * arm * 60 * dt) / (far || 1));
          h.at[0] = was[0] + x * go; h.at[2] = was[2] + z * go;
          if (go * far < far - 0.005 || h.at[1] > floor + 0.05 * arm) h.swing = true; else if (!h.swing) h.at[1] = h.to[1];
        }
      } else if (has[a]) {
        // Let go when the body has passed it, or before the arm is stretched out to the side or behind.
        const root = this.roots[a], full = this.stretch(h.at, root, arm, this.palm[a]), front = root ? ((h.at[0] - root[0]) * sn + (h.at[2] - root[2]) * cs) / arm : 1;
        const late = Math.max(this.world.boxes.length && this.tipped[a] > 0.045 * arm ? 1 : 0, (0.28 * arm - along(h)) / arm, Math.abs(beside(h)) / arm - 1.1, front < 0.5 ? full - 0.82 : full - 1) + (speed > 0.05 ? 0.02 : 0);
        // One that hangs over a high edge finds no ground: it bears nothing and holds nobody back.
        const hangs = !!root && root[1] - h.at[1] - this.palm[a] > 0.98 * arm;
        if (front < 0.5 && !hangs) this.slack = Math.min(this.slack, ease(1, 0.94, full));
        // Nor can it fold any further: with the shoulder right over the hand, the body waits until the other one is down.
        if (root && has[1 - a] && hands[1 - a].swing) this.slack = Math.min(this.slack, ease(0.25, 0.42, full));
        if (late > need) { need = late; next = a; }
      }
    }
    // The body hangs on something: the way it is meant to go waits for it.
    const hip = this.roots[4];
    if (hip) this.slack = Math.min(this.slack, 1 - ease(0.25, 0.6, ((i.x - hip[0]) * sn + (i.z - hip[2]) * cs) / arm));
    // Turning over from the back, the shoulders still move too much for a hand to stay.
    for (const a of [0, 1]) if (this.since < (hands[1 - a].swing ? 1.4 : 2.5) && has[a] && !hands[a].swing && this.stretch(hands[a].at, this.roots[a], arm, this.palm[a]) > 1.02) this.lift(a);
    // The one that has just landed is drawn a little behind: it lies there before the other lets go, if it gets there at all.
    const o = 1 - next, down = next < 0 || !has[o] || this.world.boxes.length > 0 || need > 0.2 || this.waits > 0.07 || !this.roots[o] || this.high[o] < hands[o].at[1] + this.palm[o] + 0.006;
    this.waits = down ? 0 : this.waits + dt;
    if (next >= 0 && down && !hands[next].swing && (!hands[o].swing || !has[o])) this.lift(next);
    if (this.since > 1) {
      // Slowly, the trunk is heavy: what a single heave lifts is not meant.
      // Measured over the lowest ground one arm ahead, so that it is down before the shoulders come over an edge; far below there is nothing to reach.
      const over = (r: number[], far: number) => r[1] - this.world.top(r[0] + sn * far, r[2] + cs * far, r[1]);
      let high = 0, edge = false;
      for (const a of [0, 1]) {
        const r = this.roots[a];
        if (!has[a] || !r) continue;
        const here = over(r, 0), low = Math.max(here, ...[0.4, 0.8].map(k => over(r, k * arm)).filter(y => y < here + 0.7 * arm));
        high = Math.max(high, (low - this.palm[a]) / arm);
        edge ||= !s.rocks && (low > here + 0.03 || (!hands[a].swing && Math.abs(hands[a].at[1] - this.base) > 0.03));
      }
      // On an edge lower, and at once: one hand stands high there, the other has to reach far down.
      this.sink = clamp(this.sink + clamp(s.rocks ? high - 0.66 : Math.max(high - (edge ? 0.66 : 0.8), 0.8 * (this.chest - 0.5)), -0.2, 0.3) * (edge ? 3 : 1) * dt, 0, 0.7);
    }
    // The heave comes when both hands have hold; while one reaches it only holds what it has won.
    this.heave += ((speed > 0.03 && !hands.some((h, a) => has[a] && h.swing) ? 1 : 0) - this.heave) * follow(8, dt);
    const reach = (has[0] ? along(hands[0]) : 0) - (has[1] ? along(hands[1]) : 0), pull = clamp(reach / arm, -1, 1);
    this.roll += (pull - this.roll) * follow(9, dt);
    clear(p);
    this.trunk(p, Math.sin(this.t * 2.6), this.sink);
    // Over an edge it heaves itself, it is not flung up.
    this.base += clamp(this.world.top(i.x, i.z) - this.base, -0.8 * dt, 0.3 * dt);
    p[P.hip] = i.x; p[P.hip + 1] += this.base; p[P.hip + 2] = i.z;
    p[P.yaw] = i.yaw - this.roll * 0.12; p[P.front] = i.yaw;
    p[P.belly + 1] = -this.roll * 0.12; p[P.belly + 2] = -this.roll * 0.12;
    p[P.chest + 1] = -this.roll * 0.14; p[P.chest + 2] = -this.roll * 0.16;
    p[P.head] = 0.12 * Math.sin(this.t * 0.9 + this.seed); p[P.head + 1] = mix(-0.3, 0.16, this.heave * ease(0.05, 0.2, speed)); p[P.head + 2] = this.roll * 0.18;
    for (const a of [0, 1]) {
      const o = P.arm[a], l = P.leg[a], sg = a ? -1 : 1, h = hands[a], f = this.feet[a], leg = s.thigh + s.shin;
      p[o + A.swing] = 1.2; p[o + A.out] = 0.5; p[o + A.elbow] = 0.6;
      if (has[a]) {
        for (let c = 0; c < 3; c++) p[o + A.hand + c] = h.at[c];
        p[o + A.hand + 1] += this.palm[a];
        p.set(flatHand([0, 0, 0, 1], a, i.yaw - sg * 0.25), o + A.turn);
        p[o + A.reach] = 1; p[o + A.hold] = h.swing && !this.world.boxes.length ? 0.4 : 0.85;
        p[o + A.elbowTo] = cs * sg - sn * 0.1; p[o + A.elbowTo + 1] = 0.5; p[o + A.elbowTo + 2] = -sn * sg - cs * 0.1;
      }
      p[P.curl + a] = h.swing ? 0.2 : 0.45;
      // What is left of a cut leg drags along, a little bent.
      p[l + L.free] = 1; p[l + L.lift] = 0.2; p[l + L.out] = 0.2; p[l + L.twist] = 0.35; p[l + L.knee] = 0.3; p[l + L.foot] = 0.8;
      if (alive[B.shin[a]] <= 0 || alive[B.foot[a]] <= 0) continue;
      const back = (f.at[0] - i.x) * sn + (f.at[2] - i.z) * cs, wide = ((f.at[0] - i.x) * cs - (f.at[2] - i.z) * sn) * sg;
      // It draws up together with the opposite arm, sooner if it has nothing left to push with.
      if (!f.swing && speed > 0.05 && (back < -0.93 * leg || (back < -0.55 * leg && this.stretch(f.at, this.roots[2 + a], leg, this.edge[a]) > 0.93) || this.stretch(f.at, this.roots[2 + a], leg, this.edge[a]) > 0.98 || (hands[1 - a].swing && hands[1 - a].u < 0.3 && back < -0.72 * leg)) || (!f.swing && Math.abs(wide - 0.25 * leg) > 0.3 * leg)) { f.swing = true; f.u = 0; f.from = f.at.slice(); }
      if (f.swing) {
        f.u = Math.min(1, f.u + dt / clamp((0.3 * leg) / (speed + 0.25), 0.28, 0.6));
        const x = sg * 0.34 * leg, z = -0.46 * leg, k = ease(0, 1, f.u), last = f.u > 0.6 ? f.to.slice() : undefined, waits = this.comes[a] > 0;
        f.to[0] = i.x + cs * x + sn * z; f.to[2] = i.z - sn * x + cs * z; this.within(f.to, this.roots[2 + a], 0.9 * leg, i, this.edge[a], 0.06 * leg);
        // On its side the shoe reaches back from the ankle to the sole. Clear the lip before taking weight.
        if (this.world.boxes.length) for (let d = s.ankle; d > 0; d -= 0.02) {
          if (this.world.top(f.to[0] - sn * s.ankle, f.to[2] - cs * s.ankle, f.to[1] + 0.3) <= f.to[1] + 0.03) break;
          f.to[0] += sn * 0.02; f.to[2] += cs * 0.02;
        }
        // Like a hand: about to land it no longer changes between the top of an edge and the ground below it.
        if (last && (waits || Math.abs(last[1] - f.to[1]) > 0.03)) for (let c = 0; c < 3; c++) f.to[c] = last[c];
        for (let c = 0; c < 3; c++) f.at[c] = mix(f.from[c], f.to[c], k);
        f.at[1] = Math.max(f.at[1], this.world.top(f.at[0], f.at[2], f.at[1] + 0.3)) + Math.sin(Math.PI * f.u) * 0.04 * leg;
        // It bears once it is there, or it would slide the last bit; the place itself waits.
        const foot = this.ankles[a], far = f.u >= 1 && foot ? Math.hypot(foot[0] - f.at[0], foot[2] - f.at[2]) : 0;
        this.comes[a] = far > 0.02 * leg ? this.comes[a] + dt : 0;
        if (f.u >= 1 && (!this.comes[a] || this.comes[a] > 0.2)) { f.swing = false; this.comes[a] = 0; }
      }
      p[l + L.free] = 0;
      for (let c = 0; c < 3; c++) p[l + L.ankle + c] = f.at[c];
      p[l + L.ankle + 1] += this.edge[a];
      p.set(this.pressed([0, 0, 0, 1], a, i.yaw), l + L.turn);
      p[l + L.kneeTo] = cs * sg + sn * 0.5; p[l + L.kneeTo + 1] = 1.6; p[l + L.kneeTo + 2] = -sn * sg + cs * 0.5;
    }
  }
}
