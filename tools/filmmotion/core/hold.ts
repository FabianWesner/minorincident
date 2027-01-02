// Two hands on a long gun: carried across the body, up on the run, at the shoulder to aim, back for a new magazine. The gun is led,
// the hands follow it. Where it goes comes from the figure's own shoulders, trunk and head, so that it fits everybody.
import { clamp, cross, ease, follow, mix, qaxis, qbasis, qmul, qrot, qslerp, spring, wrap, type Vec } from './math';
import { A, bendOf, P, Solved, type Pose } from './pose';
import { self } from './body';
import { B, type Skeleton } from './skeleton';
import type { Gait, Intent } from './gait';
import type { Weapon } from './weapons';

/** Heading to the left and height of the barrel, and the grip from the right shoulder in arm lengths: to the left, up, ahead. */
type Way = { az: number; el: number; at: [number, number, number] };
const ways = {
  low: { az: 0.62, el: -0.5, at: [0.02, -0.6, 0.36] }, run: { az: 0.95, el: 0.42, at: [0.06, -0.62, 0.36] }, fill: { az: 0.5, el: 0.3, at: [0.05, -0.42, 0.42] },
} satisfies Record<string, Way>;
const g = [0, 0, 0], v = [0, 0, 0], x = [0, 0, 0], y = [0, 0, 0], z = [0, 0, 0], q = [0, 0, 0, 1], r = [0, 0, 0, 1], bent = [0, 0, 0];
export class Hold {
  /** 0: the hands are free, 1: both are on the gun. */
  on = 0;
  /** 0 carried, 1 at the shoulder. */
  up = 0;
  target?: number[];
  /** The gun as planned: its turn (X along the barrel, Y up), and the grip. */
  readonly turn = [0, 0, 0, 1];
  readonly grip = [0, 0, 0];
  /** Where the barrel points: heading and height. */
  private readonly dir = [0, 0];
  private raised = false;
  private tuck = 0;
  /** Raised from how it is carried: it looks at the target at once, not at the one before. */
  private anew = false;
  private pace = 5;
  private run = 0;
  private filling = 0; private fills = 0;
  private sinceShot = 9;
  private readonly back = [0, 0];
  private readonly climb = [0, 0];
  private readonly about = [0, 0];
  private readonly probe: Solved;
  private readonly arm: number;
  /** How far the body pushes the gun off: out in front of the trunk for each way to carry it, and right of or below the face. */
  private room?: { low: number; run: number; fill: number; aim: [number, number] };
  constructor(private readonly s: Skeleton, readonly gun: Weapon, private readonly size: number) {
    this.probe = new Solved(s);
    this.arm = s.upper + s.fore;
  }
  /** At the shoulder and on the target in `seconds`. */
  raise(seconds: number, target?: number[]) {
    if (this.up <= 0) this.anew = true;
    this.raised = true; this.target = target;
    this.pace = Math.max(this.pace, (1 - this.up) / Math.max(1 / 60, seconds));
  }
  /** The shot leaves in this very tick: up and on the target, wherever it was. */
  now() { this.raise(0.05, this.target); this.up = 1; this.anew = true; }
  lower() { this.raised = false; this.pace = 2.6; }
  shoot() {
    const k = this.gun.kick ?? 1;
    this.back[1] += 1.3 * k; this.climb[1] += 5.5 * k;
    this.sinceShot = 0;
    // Nobody shoots from the hip: whoever is asked to is up at once.
    if (this.up < 1) this.raise(0.07, this.target);
  }
  /** A new magazine, or shells, until `seconds` from now. */
  reload(seconds: number) { this.filling = this.fills = seconds; }
  get reloading() { return this.filling > 0; }
  /** Before the feet are planned. `free`: it stands on its legs and nothing else needs the hands. */
  step(dt: number, free: boolean, i: Intent, gait: Gait, busy: number[]) {
    this.on = clamp(this.on + (free ? dt / 0.45 : -dt / 0.12), 0, 1);
    const want = this.raised && this.filling <= 0 ? 1 : 0;
    this.up = clamp(this.up + clamp(want - this.up, -2.8 * dt, this.pace * dt), 0, 1);
    if (this.up >= 1) this.pace = 5;
    this.filling = Math.max(0, this.filling - dt);
    this.sinceShot += dt;
    this.run += (ease(0.35, 0.8, Math.hypot(i.vx, i.vz) / (gait.leg * 4.5)) - this.run) * follow(6, dt);
    spring(this.back, 0, 5.5, 0.75, dt); spring(this.climb, 0, 4.5, 0.7, dt);
    if (!free) return;
    const u = this.shouldered;
    this.tuck = ease(0, 1, gait.tuck);
    if (this.filling > 0) gait.minded = true;
    busy[0] = busy[1] = this.on;
    // Side on, the left foot ahead, the weight over it.
    gait.more[3] -= 0.22 * u; gait.more[2] += 0.02 * u - 0.3 * this.back[0]; gait.more[1] -= 0.03 * u;
    if (u > 0.01) { gait.guard[0] = 0.17 * u; gait.guard[1] = -0.15 * u; gait.guard[2] = 1 + 0.2 * u; gait.minded = true; }
  }
  private get shouldered() { return ease(0, 1, this.up); }
  /** What the gun's box has to give way along `n` (a unit way across the barrel) so that none of these bodies is inside it. */
  private push(t: Solved, bodies: number[], grip: Vec, turn: Vec, n: Vec, room: number) {
    const { gun, size: k, s } = this, [low, high, half] = gun.box!, inv = [-turn[0], -turn[1], -turn[2], turn[3]], m = qrot([0, 0, 0], inv, n), side = Math.abs(m[2]) * half * k + (m[1] > 0 ? -low * m[1] : high * -m[1]) * k;
    let most = 0;
    for (const b of bodies) for (let i = 0; i < s.shell[b].length; i += 3) {
      qrot(v, t.Q[b], s.shell[b].subarray(i, i + 3));
      for (let c = 0; c < 3; c++) v[c] += t.at[b][c] - grip[c];
      qrot(v, inv, v);
      if (v[0] < gun.butt![0] * k || v[0] > gun.hit[0] * k || (Math.abs(m[2]) > 0.7 ? v[1] < low * k - 0.02 || v[1] > high * k + 0.01 : Math.abs(v[2]) > half * k + 0.015)) continue;
      most = Math.max(most, v[0] * m[0] + v[1] * m[1] + v[2] * m[2] + side + room);
    }
    return most;
  }
  /** Turn of a gun that points to `az` (left of the heading) and `el`. */
  private point(o: number[], yaw: number, az: number, el: number) {
    const a = yaw + az, c = Math.cos(el);
    x[0] = Math.sin(a) * c; x[1] = Math.sin(el); x[2] = Math.cos(a) * c;
    z[0] = -Math.cos(a); z[1] = 0; z[2] = Math.sin(a);
    cross(y, z, x);
    qbasis(o, x, y, z);
    return o;
  }
  /** How much further ahead it is carried, so that no arm is pressed against the trunk. */
  private ahead = 0;
  /** Where a hand does not quite get to it, the gun comes to the hand. */
  private readonly give = [0, 0, 0];
  /** By how much hand or forearm n is too close to the trunk or the head, as the body keeps them apart; below 0: room to spare. */
  private close(t: Solved, n: number) {
    const { s } = this, mid = (b: number, o: number[]) => { qrot(o, t.Q[b], s.com[b]); for (let c = 0; c < 3; c++) o[c] += t.at[b][c]; return o; };
    let most = -1;
    for (const [a, b, k] of self) if ((a === B.hand[n] || a === B.fore[n]) && b < 4) {
      mid(a, x); mid(b, y);
      most = Math.max(most, k * (s.radius[a] + s.radius[b]) - Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]));
    }
    return most;
  }
  /** Lays gun and hands over a planned pose. */
  write(p: Pose, i: Intent, dt: number) {
    if (this.on <= 0) return;
    if (this.on < 0.05) for (let n = 0; n < 12; n++) this.put(p.slice(), i, 0.1);
    this.put(p, i, dt);
  }
  private put(p: Pose, i: Intent, dt: number) {
    const { probe: t, gun, size: k, arm, s } = this, u = this.shouldered, n0 = this.filling > 0 ? 1 - this.filling / this.fills : 0, fill = ease(0, 0.18, n0) * (1 - ease(0.84, 1, n0));
    // The trunk goes with it: turned side on behind the gun, the head stays on the target and comes down to the sights.
    const soft = 0.02 * this.back[1];
    p[P.belly + 2] -= 0.2 * u; p[P.chest + 2] -= 0.24 * u + soft; p[P.chest] += 0.09 * u - soft; p[P.belly] += 0.05 * u;
    p[P.head + 1] += 0.06 * u + 0.12 * fill; p[P.head + 2] += 0.1 * u;
    p[P.arm[1] + A.shrug] += 0.16 * u;
    t.solve(p, true);
    const chest = t.Q[2], shoulder = (n: number) => { const o = qrot([0, 0, 0], chest, s.offset[B.arm[n]]); for (let c = 0; c < 3; c++) o[c] += t.at[2][c]; return o; }, right = shoulder(1), left = shoulder(0);
    const front = qrot([0, 0, 0], chest, [0, 0, 1]), yaw = Math.atan2(front[0], front[2]), sn = Math.sin(yaw), cs = Math.cos(yaw);
    const carried = (w: Way, out: number, o: number[]) => {
      const [l, h, f] = w.at, a = yaw + w.az, side = [-Math.cos(a), 0, Math.sin(a)];
      o[0] = right[0] + (cs * l + sn * f) * arm; o[1] = right[1] + h * arm; o[2] = right[2] + (cs * f - sn * l) * arm;
      for (let c = 0; c < 3; c++) o[c] += side[c] * out + (c === 0 ? sn : c === 2 ? cs : 0) * this.ahead + this.give[c];
      return o;
    };
    const pocket = (turn: Vec, off: Vec, o: number[]) => {
      const b = qrot([0, 0, 0], chest, [0.12 * arm, -0.02 * arm, 0.6 * s.radius[2]]), n = qrot([0, 0, 0], turn, [-gun.butt![0] * k, -gun.butt![1] * k - off[1], off[0]]);
      for (let c = 0; c < 3; c++) o[c] = right[c] + b[c] + n[c];
      return o;
    };
    if (!this.room) {
      const out = (w: Way) => { carried(w, 0, g); this.point(q, yaw, w.az, w.el); const a = yaw + w.az; return Math.min(0.3 * arm, this.push(t, [0, 1, 2], g, q, [-Math.cos(a), 0, Math.sin(a)], 0.012)); };
      const level = this.point([0, 0, 0, 1], i.yaw, 0, 0), low = pocket(level, [0, 0], [0, 0, 0]), chin = t.at[3][1] + s.shell[3].reduce((m, n, c) => (c % 3 === 1 && n < m ? n : m), 0);
      // A long neck: the gun comes up to the head, as far as a shoulder still bears it.
      const up = clamp(chin + 0.3 * s.radius[3] - low[1] - gun.box![1] * k, 0, 0.2 * arm), at = pocket(level, [0, -up], [0, 0, 0]), aside = this.push(t, [3], at, level, qrot([0, 0, 0], level, [0, 0, 1]), 0.004), below = this.push(t, [3], at, level, [0, -1, 0], 0.004);
      this.room = { low: out(ways.low), run: out(ways.run), fill: out(ways.fill), aim: aside < 1.2 * below ? [aside, -up] : [0, below - up] };
    }
    const run = this.run * (1 - fill), w: Way = { az: mix(mix(ways.low.az, ways.run.az, run), ways.fill.az, fill), el: mix(mix(ways.low.el, ways.run.el, run), ways.fill.el, fill), at: [0, 1, 2].map(c => mix(mix(ways.low.at[c], ways.run.at[c], run), ways.fill.at[c], fill)) as Way['at'] };
    // Fold the muzzle up across the chest. A reload or aim has its own grip.
    w.el = mix(w.el, 1.14, this.tuck * (1 - fill));
    // Carried, it swings with the trunk; at the shoulder it stays on the target.
    this.point(this.turn, yaw, w.az, w.el);
    carried(w, mix(mix(this.room.low, this.room.run, run), this.room.fill, fill), this.grip);
    if (u > 0) {
      const to = this.target, dx = to ? to[0] - right[0] : Math.sin(i.yaw), dy = to ? to[1] - right[1] : 0, dz = to ? to[2] - right[2] : Math.cos(i.yaw), far = Math.hypot(dx, dz);
      const az = far > 0.3 ? Math.atan2(dx, dz) : i.yaw, el = clamp(Math.atan2(dy, Math.max(0.5, far)), -0.9, 0.9), most = this.anew ? Infinity : 9 * dt;
      this.anew = false;
      // From one target to the next it swings over.
      this.dir[0] += clamp(wrap(az - this.dir[0]), -most, most); this.dir[1] += clamp(el - this.dir[1], -most, most);
      const aimed = this.point([0, 0, 0, 1], 0, this.dir[0], this.dir[1]);
      qmul(aimed, aimed, qaxis(r, 0, 0, 1, this.climb[0] * 0.55));
      pocket(aimed, this.room.aim, g);
      qrot(v, aimed, [-this.back[0], 0, 0]);
      for (let c = 0; c < 3; c++) this.grip[c] = mix(this.grip[c], g[c] + v[c], u);
      qslerp(this.turn, this.turn, aimed, u);
    }
    // The left hand as far out under the fore-end as its arm reaches; for a new magazine down to the belt and back.
    const inGun = (a: number, b: number) => { const o = qrot([0, 0, 0], this.turn, [a * k, b * k, 0]); for (let c = 0; c < 3; c++) o[c] += this.grip[c]; return o; };
    const [near, end, under] = gun.fore!, at = inGun(0, under), d = qrot([0, 0, 0], this.turn, [1, 0, 0]), e = at.map((n, c) => n - left[c]), along = e[0] * d[0] + e[1] * d[1] + e[2] * d[2], gap = (0.94 * arm) ** 2 - (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 - along ** 2);
    let hand = inGun(clamp((gap > 0 ? Math.sqrt(gap) - along : 0) / k, near, end) - (gun.pump ?? 0) * ease(0.12, 0.24, this.sinceShot) * (1 - ease(0.26, 0.4, this.sinceShot)), under);
    let away = 0;
    if (this.filling > 0 && gun.feed) {
      const port = inGun(...gun.feed.at), belt = qrot([0, 0, 0], t.Q[0], [s.radius[0] * 1.05, 0.02, s.radius[0] * 0.75]);
      for (let c = 0; c < 3; c++) belt[c] += t.at[0][c];
      const trips = gun.feed.how === 'shells' ? 3 : 1, m = clamp((n0 - 0.16) / 0.66, 0, 1) * trips, f = m % 1;
      // From the port to the belt, a moment there, and back up with something in it.
      const down = m >= trips ? 0 : ease(0.08, 0.42, f) * (1 - ease(0.52, 0.9, f));
      away = ease(0.04, 0.16, n0) * (1 - ease(0.84, 0.97, n0));
      hand = hand.map((n, c) => mix(n, mix(port[c], belt[c], down) + front[c] * Math.sin(Math.PI * down) * 0.1 * arm, away));
    }
    // Right: fingers around the grip, thumb up. Left: its palm under the fore-end or, where the wrist wants that, round its left side; fingers across and ahead.
    const up = qrot([0, 0, 0], this.turn, [0, 1, 0]), over = qrot([0, 0, 0], this.turn, [0, 0, 1]), back = d.map(n => -n), first = qbasis([0, 0, 0, 1], cross([0, 0, 0], back, up), back, up);
    this.lay(p, t, 1, this.grip, () => first, [-cs * 0.75 - sn * 0.2, -0.9 + 0.25 * u, sn * 0.75 - cs * 0.2], dt);
    this.lay(p, t, 0, hand, a => {
      const c = Math.cos(a), n = Math.sin(a), palm = up.map((v, k) => -v * c - over[k] * n), fingers = over.map((v, k) => -0.8 * (v * c - up[k] * n) - 0.6 * d[k]);
      return qbasis([0, 0, 0, 1], palm, fingers, cross([0, 0, 0], palm, fingers));
    }, [cs * 0.9 - sn * 0.1, -1, -sn * 0.9 - cs * 0.1], dt);
    // Room to spare is given back slowly.
    const tight = Math.max(this.close(t, 0), this.close(t, 1)) + 0.01 * arm;
    this.ahead = clamp(this.ahead + tight * follow(tight > 0 ? 12 : 3, dt), 0, 0.4 * arm);
    for (let c = 0; c < 3; c++) this.give[c] = clamp(this.give[c] * (1 - follow(0.6, dt)) + ((away > 0 ? 0 : this.lack[0][c]) + this.lack[1][c]) * (1 - u) * follow(20, dt), -0.25 * arm, 0.25 * arm);
    p[P.curl] = mix(p[P.curl], (gun.closes ?? 0.65) - 0.15 * away, this.on);
    p[P.curl + 1] = mix(p[P.curl + 1], 0.8, this.on);
  }
  /** How far round the fore-end the left palm sits. */
  private readonly round = [0, 0];
  /** Brings one hand to its place, turned as wanted or as near as its wrist gets, with the elbow, and the palm round the barrel, where that goes best. */
  private lay(p: Pose, t: Solved, n: number, grip: Vec, turned: (round: number) => Vec, elbow: number[], dt: number) {
    // The left palm itself lies against the gun, not the middle of a closed fist.
    const { s, on } = this, pad = n ? s.grip[1] : [s.grip[0][0] + 0.0065 * s.height, s.grip[0][1], s.grip[0][2]], o = P.arm[n], reach = p[o + A.reach], hold = p[o + A.hold], sh = t.at[B.arm[n]], axis = [0, 0, 0], miss = [0, 0], pole = [0, 0, 0];
    const go = (a: number, w: number, rounds: number) => {
      const turn = turned(w);
      for (let c = 0; c < 4; c++) p[o + A.turn + c] = turn[c];
      p[o + A.reach] = p[o + A.hold] = 1;
      for (let m = 0; m < rounds; m++) {
        qrot(v, p.subarray(o + A.turn, o + A.turn + 4), pad);
        for (let c = 0; c < 3; c++) { p[o + A.hand + c] = grip[c] - v[c]; axis[c] = p[o + A.hand + c] - sh[c]; }
        const l = Math.hypot(axis[0], axis[1], axis[2]) || 1;
        qrot(pole, qaxis(q, axis[0] / l, axis[1] / l, axis[2] / l, a), elbow);
        for (let c = 0; c < 3; c++) p[o + A.elbowTo + c] = pole[c];
        t.missed(p, n, miss);
        // The wrist gives what it can: the palm has to be at the gun all the same.
        for (let c = 0; c < 4; c++) p[o + A.turn + c] = t.Q[B.hand[n]][c];
      }
      const h = t.Q[B.hand[n]], off = 2 * Math.acos(Math.min(1, Math.abs(h[0] * turn[0] + h[1] * turn[1] + h[2] * turn[2] + h[3] * turn[3])));
      // Rolled as far as it goes, a forearm has nothing left to give.
      const rolled = Math.max(0, Math.abs(bendOf(bent, t.Q[B.fore[n]], h)[2]) - 0.9);
      const over = Math.max(0, this.close(t, n)) / (s.upper + s.fore);
      return 60 * over * over + 4 * rolled * rolled + 150 * miss[0] * miss[0] + off * off + 0.12 * a * a + 0.1 * (w - 0.3) ** 2;
    };
    let best = this.about[n], round = this.round[n], least = go(best, round, 2);
    // A better place is looked for every third time only, or at once when this one gets worse: the hand moves on to the last one found meanwhile.
    const sought = this.sought[n], look = on < 0.05 || ++sought[2] >= 3 || least > 1.15 * sought[3] + 0.002;
    // It looks further than it goes in one tick, or it would stay behind where only another elbow reaches.
    const first = on < 0.05, was = [best, round], wide = first ? 2 : 0.4, rounds = n ? [0] : [0, -1, 1];
    if (look) for (let z = first ? 3 : 1, d = wide; z > 0; z--, d /= 3) {
      const [a0, w0] = [best, round];
      for (const x of [0, -1, 1]) for (const y of rounds) for (const k of first ? [1, 0.5] : [1, 0.1]) {
        if (!x && !y) continue;
        const a = clamp(a0 + x * d * k, -1, 1), w = n ? 0 : clamp(w0 + y * d * k, -0.3, 1.5), c = go(a, w, 2);
        if (c < least - 1e-4) { least = c; best = a; round = w; }
      }
    }
    if (look) { sought[0] = best; sought[1] = round; sought[2] = 0; sought[3] = least; } else { best = sought[0]; round = sought[1]; }
    if (!first) { best = was[0] + clamp(best - was[0], -5 * dt, 5 * dt); round = was[1] + clamp(round - was[1], -5 * dt, 5 * dt); }
    this.about[n] = best; this.round[n] = round;
    go(best, round, 3);
    qrot(v, t.Q[B.hand[n]], pad);
    for (let c = 0; c < 3; c++) this.lack[n][c] = t.at[B.hand[n]][c] + v[c] - grip[c];
    p[o + A.reach] = mix(reach, 1, on); p[o + A.hold] = mix(hold, 1, on);
  }
  /** The best place found for each hand, how many times ago, and how good it was. */
  private readonly sought = [[0, 0, 9, 0], [0, 0, 9, 0]];
  /** From where each hand should be to where it gets. */
  private readonly lack = [[0, 0, 0], [0, 0, 0]];
}
