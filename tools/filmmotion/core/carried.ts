// What a figure has with it besides a weapon, and may lose: a box on its back, a shield on the left arm, a stick it walks with.
// Plain numbers only: whoever draws the things finds each in the world (`at`, `turn`), in the axes of its own file.
import { clamp, cross, ease, follow, mix, qaxis, qbasis, qconj, qmul, qnorm, qrot, qslerp, unit, wrap, type Vec } from './math';
import { A, P, Solved, type Pose } from './pose';
import { Skinning } from './skinning';
import { B, N, bodies } from './skeleton';
import type { Figure } from './figure';
import type { World } from './world';

const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], q = [0, 0, 0, 1];
/** Something hard that nobody holds any more: it falls, tips over its edges, slides aside from whoever lies there, and comes to rest. */
export class Block {
  /** On the ground, and nothing pushes it. */
  rests = false;
  private since = 0; private still = 0;
  private readonly speed: number[]; private readonly spin: number[];
  private readonly light: number[];
  /** `at`: its middle; `half`: half its size; `points`: what touches the ground, against the middle; `up`: the side of its own that ends up above, if nothing speaks against it. */
  constructor(readonly at: number[], readonly turn: number[], speed: Vec, spin: Vec, readonly half: number[], readonly points: number[][], readonly up: Vec) {
    this.speed = Array.from(speed, (n, k) => clamp(n, k === 1 ? -5 : -1.4, k === 1 ? 0.3 : 1.4)); this.spin = Array.from(spin, n => clamp(n, -6, 6));
    const [x, y, z] = half;
    this.light = [3 / (y * y + z * z), 3 / (x * x + z * z), 3 / (x * x + y * y)];
  }
  /** What a push `p` at `r` from the middle adds to the spin; the block weighs 1. */
  private twist(r: Vec, p: Vec) {
    const { turn, light } = this, l = qrot([0, 0, 0], qconj(q, turn), cross([0, 0, 0], r, p));
    for (let k = 0; k < 3; k++) l[k] *= light[k];
    return qrot(l, turn, l);
  }
  private push(r: Vec, p: Vec) {
    const l = this.twist(r, p);
    for (let k = 0; k < 3; k++) { this.speed[k] += p[k]; this.spin[k] += l[k]; }
  }
  /** What a push of 1 along `n` at `r` changes there. */
  private gives(r: Vec, n: Vec) {
    const l = this.twist(r, n), v = cross([0, 0, 0], l, r);
    return 1 + v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  }
  /** `bodies`: middle and radius of each part it must not lie in; `out`: the way along the ground that leads aside from them. */
  tick(dt: number, world: World, bodies: number[][], out: Vec) {
    if (this.rests) return;
    this.since += dt;
    const { at, turn, speed, spin, half } = this, parts = 4, h = dt / parts;
    let inside = 0, under = 0;
    for (let n = 0; n < parts; n++) {
      speed[1] -= 9.81 * h;
      inside = 0;
      for (const [x, y, z, r] of bodies) {
        a[0] = x - at[0]; a[1] = y - at[1]; a[2] = z - at[2];
        qrot(b, qconj(q, turn), a);
        for (let k = 0; k < 3; k++) c[k] = clamp(b[k], -half[k], half[k]);
        const deep = r - Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]);
        if (deep <= 0) continue;
        inside = Math.max(inside, deep);
        // It lies on somebody: that bears it, and it slides off. Beside somebody it is only pushed away over the ground.
        if (at[1] - y > 0.5 * r && speed[1] < 0) speed[1] += Math.min(-speed[1], 60 * h);
        const fast = Math.min(1.3, 0.25 + 9 * deep), v = speed[0] * out[0] + speed[2] * out[2], k = Math.max(0, fast - v) * Math.min(1, 30 * h);
        speed[0] += k * out[0]; speed[2] += k * out[2];
      }
      // The heavy side goes down.
      const lean = cross([0, 0, 0], qrot([0, 0, 0], turn, this.up), [0, 1, 0]);
      for (let k = 0; k < 3; k++) { spin[k] += lean[k] * 9 * h; at[k] += speed[k] * h; }
      const w = Math.hypot(...spin);
      if (w > 1e-6) { qmul(turn, qaxis(q, spin[0] / w, spin[1] / w, spin[2] / w, w * h), turn); qnorm(turn); }
      let touch = 0;
      under = 0;
      for (const p of this.points) {
        const r = qrot([0, 0, 0], turn, p), deep = world.top(at[0] + r[0], at[2] + r[2], at[1] + r[1] + 0.12) - at[1] - r[1];
        if (deep <= 0) continue;
        touch++; under = Math.max(under, deep);
        const v = cross([0, 0, 0], spin, r);
        for (let k = 0; k < 3; k++) v[k] += speed[k];
        // It hardly bounces, and rubs.
        const j = Math.max(0, -v[1] * (v[1] < -0.8 ? 1.22 : 1)) / this.gives(r, [0, 1, 0]), s = Math.hypot(v[0], v[2]);
        if (j > 0) this.push(r, [0, j, 0]);
        if (s < 1e-4) continue;
        const n = [-v[0] / s, 0, -v[2] / s], f = Math.min(s / this.gives(r, n), 0.5 * (j + 3 * h) * (inside > 0.01 ? 0.25 : 1));
        this.push(r, [n[0] * f, 0, n[2] * f]);
      }
      at[1] += Math.max(0, under - 0.0008) * (under > 0.03 ? 1 : 0.35);
      const slow = Math.exp(-(touch > 2 ? 9 : touch ? 2.5 : 0.4) * h), rub = touch > 2 ? Math.exp(-3 * h) : 1;
      for (let k = 0; k < 3; k++) spin[k] *= slow;
      speed[0] *= rub; speed[2] *= rub;
    }
    this.still = inside < 0.015 && under < 0.012 && Math.hypot(...speed) < 0.09 && Math.hypot(...spin) < 0.4 ? this.still + dt : 0;
    this.rests = this.still > 0.35 && this.since > 1 || (this.since > 3 && Math.hypot(...speed) < 0.2);
  }
}
/** One thing: `at` and `turn` bring its own file into the world, `mid`, `half` and `points` (against the middle) are its size there. `lost`: it lies about, or is on its way down. */
export type Thing = { at: number[]; turn: number[]; mid: number[]; half: number[]; points: number[][]; lost?: Block };
export type Kind = 'load' | 'shield' | 'stick';
/** The mesh of a figure's file that is a thing on its back, and no part of its body. */
export const isLoad = (mesh: string) => /^bag(_|$)/.test(mesh);

const things = (cloud: ArrayLike<number>, take: (i: number) => boolean): Thing => {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], points = new Map<number, number[]>();
  for (let i = 0; i < cloud.length; i += 3) if (take(i)) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], cloud[i + k]); high[k] = Math.max(high[k], cloud[i + k]); }
  const mid = low.map((n, k) => (n + high[k]) / 2);
  // The furthest points in 26 directions.
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    let best = 0, far = -Infinity;
    for (let i = 0; i < cloud.length; i += 3) { const r = (cloud[i] - mid[0]) * x + (cloud[i + 1] - mid[1]) * y + (cloud[i + 2] - mid[2]) * z; if (r > far + 1e-6) { far = r; best = i; } }
    if (x || y || z) points.set(best, mid.map((n, k) => cloud[best + k] - n));
  }
  return { at: [0, 0, 0], turn: [0, 0, 0, 1], mid, half: low.map((n, k) => (high[k] - n) / 2), points: [...points.values()] };
};
/** What may come up behind the plate, and the joints of these bodies. */
const joint: Record<number, string> = { [B.hip]: 'hip', [B.belly]: 'torso', [B.head]: 'head', [B.leg[0]]: 'legL', [B.leg[1]]: 'legR', [B.shin[0]]: 'shinL', [B.shin[1]]: 'shinR' }, behind = Object.keys(joint).map(Number);
/** Seconds in which the arm sweeps open, and back: ten ticks of the game. */
const sweep = 10 / 60;

export class Carried {
  load?: Thing;
  shield?: Thing;
  stick?: Thing;
  /** How far the shield is out of the way, 0 to 1. */
  open = 0;
  private openFor = 0; private openAge = 9;
  private roll?: number;
  /** Which way the plate lies while he is on the ground: it stays with it, on its way to the other side its edge would dig in. */
  private flat?: number;
  /** 0: the arm lies or helps him up, 1: it holds the shield before him. */
  private up = 1;
  private aside = 0;
  /** By how much the trunk leans back so that the face stays behind the plate. */
  private bent = 0;
  /** By how much belly, belt or thigh push the lower edge of the plate out. */
  private tilt = 0;
  /** And how far the whole plate, where belt and face both push. */
  private off = 0;
  /** How it was turned a tick ago, and how loose it sits. */
  private turned?: number[]; private slack = 0;
  private probe?: Solved;
  private readonly last: Record<Kind, number[]> = { load: [0, 0, 0], shield: [0, 0, 0], stick: [0, 0, 0] };
  constructor(private readonly f: Figure) {}
  private get socket() { const { joints } = this.f.s, j = joints.indexOf('backpackSocket'); return j < 0 ? joints.indexOf('chest') : j; }
  /** What hangs on its back: the points of that mesh, x y z each, as the figure stands in its file. */
  wear(cloud?: ArrayLike<number>) {
    // The straps go round in front; what falls and rolls is the box behind.
    const z = this.f.s.bind[this.socket][2] + 0.03;
    this.load = cloud?.length ? things(cloud, i => cloud[i + 2] <= z) : undefined;
  }
  /** Takes a shield or a stick, or lays it down: the points of its file, `size` metres to one of the file. A child gets no shield. */
  take(kind: 'shield' | 'stick', cloud?: ArrayLike<number>, size = 1) {
    this[kind] = cloud?.length && !(kind === 'shield' && this.f.sheet.unharmed) ? things(Float64Array.from(cloud as Iterable<number> & ArrayLike<number>, n => n * size), () => true) : undefined;
    this.roll = this.turned = undefined; this.foot.set = false;
  }
  /** The shield has given way: the arm sweeps open, holds, and takes it up again within `seconds`. `age`: how long ago that was. */
  broken(seconds = 1.5, age = 0) { this.openFor = seconds; this.openAge = age; }

  /** A load solved against the shoulders as drawn. Keep this separate from the
   * free gait so releasing the box never feeds a pinned joint into the next step. */
  private picture?: Skinning;
  private turns?: Float64Array;
  readonly cartonAt = [0, 0, 0];
  readonly cartonTurn = [0, 0, 0, 1];
  carton(hip: number[], halfWidth: number, weight: number, offer: number, target?: { centre: { toArray(): number[] }; yaw: number; grip: number }) {
    const { f, cartonAt: at, cartonTurn: turn } = this, { s } = f;
    const skin = this.picture ??= new Skinning(s), t = this.probe ??= new Solved(s);
    const turns = this.turns ??= new Float64Array(f.drawn.length);
    turns.set(f.drawn);
    const shoulders = B.arm.map(j => f.skin.place[s.joints.indexOf(bodies[j])]);
    const across = shoulders[0].map((v, k) => v - shoulders[1][k]);
    const yaw = Math.atan2(-across[2], across[0]);
    qaxis(turn, 0, 1, 0, yaw);
    // Keep the lid level as she walks. At the exchange she brings it up and forward.
    const arm = s.upper + s.fore;
    const offset = qrot([0, 0, 0], turn, [0, -arm * mix(0.44, 0.21, offer), arm * mix(0.89, 1.1, offer)]);
    for (let k = 0; k < 3; k++) at[k] = (shoulders[0][k] + shoulders[1][k]) / 2 + offset[k] + hip[k] - f.skin.hip[k];
    if (target) {
      const goal = target.centre.toArray();
      for (let k = 0; k < 3; k++) at[k] = mix(at[k], goal[k], target.grip);
      qaxis(turn, 0, 1, 0, yaw + wrap(target.yaw - yaw) * target.grip);
    }
    const palm = qmul([0, 0, 0, 1], turn, qaxis(q, 1, 0, 0, -Math.PI / 2));
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, j = B.arm[i];
      // Only a second pair of hands on the same sides needs room: then hers move back from the tape.
      const contact = qrot([0, 0, 0], turn, [side * (halfWidth + 0.013), -0.024, -0.013 - (target?.grip ?? 0) * 0.057]);
      const pad = qrot([0, 0, 0], palm, [-side * 0.017, s.grip[i][1], 0]);
      const wrist = at.map((v, k) => v + contact[k] - pad[k]);
      const elbow = qrot([0, 0, 0], turn, [side * 0.54, -1, -0.32]);
      for (let k = 0; k < 3; k++) t.at[j][k] = shoulders[i][k] + hip[k] - f.skin.hip[k];
      t.reach(j, wrist, s.upper, s.fore, elbow, true, 1);
      for (const b of [j, j + 1, j + 2]) {
        const to = b === j + 2 ? palm : t.Q[b], part = turns.subarray(b * 4, b * 4 + 4);
        qslerp(part, part, to, weight);
      }
    }
    skin.write(turns, hip, f.solved.collar, [0, 0], [0, 0]);
    return skin;
  }

  /** Lays the arms that carry something over a planned pose, before it is solved. */
  write(p: Pose, dt: number) {
    const { alive } = this.f.body, left = this.openFor - (this.openAge += dt);
    this.open = left > 0 ? ease(0, 1, Math.min(1, this.openAge / sweep, left / sweep)) : 0;
    if (this.shield && !this.shield.lost && alive[B.hand[0]]) this.guard(p, dt);
    if (this.stick && !this.stick.lost && alive[B.hand[1]]) this.lean(p, dt);
  }
  /** Where shoulder n is in this pose. */
  private shoulder(p: Pose, n: number) {
    const { s } = this.f, t = (this.probe ??= new Solved(s));
    t.solve(p, true);
    return (qrot([0, 0, 0], t.Q[B.chest], s.offset[B.arm[n]]) as number[]).map((x, k) => x + t.at[B.chest][k]);
  }
  /** Upright between him and whoever is in front: the forearm across before the chest, the fist up. */
  private guard(p: Pose, dt: number) {
    const { f, openAge: age } = this, { s } = f, on = this.openFor > age ? 1 : 0, back = on * ease(0, 0.15, age) * (1 - ease(0.15, 0.5, age)), load = on * ease(0.23, 0.6, age) * (1 - ease(0.6, 1.37, age));
    // The blow that broke it throws the trunk back and to that side, then the weight comes forward again.
    p[P.chest] += 0.1 * load - 0.16 * back; p[P.chest + 2] += 0.2 * back - 0.08 * load; p[P.belly] -= 0.06 * back;
    p[P.chest] -= this.bent; p[P.belly] -= 0.4 * this.bent;
    // Behind a shield nobody throws himself into a blow: trunk and head stay behind the plate.
    for (const n of [P.pitch, P.belly, P.chest, P.belly + 2, P.chest + 2]) p[n] *= 1 - 0.9 * this.aside;
    const sh = this.shoulder(p, 0), step = (0.25 + 0.1 * f.gait.run) * clamp(Math.hypot(f.intent.vx, f.intent.vz) / 0.6, 0, 1), open = Math.max(this.open, step), front = qrot([0, 0, 0], this.probe!.Q[B.chest], [0, 0, 1]), yaw = f.intent.yaw + mix(0.25, 1, this.open) * wrap(Math.atan2(front[0], front[2]) - f.intent.yaw), sn = Math.sin(yaw), cs = Math.cos(yaw);
    // While the other arm strikes, the plate slides aside and still faces ahead: he stays covered. Under way it turns a little for the knees. Broken, the arm hangs and the plate with it, low and tilted.
    this.aside += ((f.actor.name ? 1 : 0) - this.aside) * follow(f.actor.name ? 14 : 4, dt);
    // Left, up, ahead of the shoulder, brought to the length of the bone: by way of the front, straight across the arm would shorten.
    const o = P.arm[0], way = (long: number, x: number[], blow: number[], go: number[], hangs: number[]) => { const v = x.map((n, k) => mix(mix(mix(n, blow[k], this.aside), go[k], step), hangs[k], this.open)), k = long / (Math.hypot(...v) || 1); return [(cs * v[0] + sn * v[2]) * k, v[1] * k, (cs * v[2] - sn * v[0]) * k]; };
    const elbow = way(s.upper, [0.06, -0.42, 0.9], [1, -0.3, 0.6], [0.86, -0.45, 0.12], [0.85, -0.65, 0.0]), fist = way(s.fore, [-0.98, 0.1, 0.17], [-0.85, 0.1, 0.5], [0.52, -0.4, 0.74], [0.6, -0.65, 0.4]);
    const x = unit(fist.map(n => -n)), z = unit(cross([0, 0, 0], x, [0, 1, 0]));
    // Fingers along the forearm, thumb up, the back of the hand to the shield.
    qbasis(q, z, x, cross([0, 0, 0], z, x));
    const up = ease(0, 1, (this.up = Math.min(1, this.up + dt / 0.45)));
    // The plate is hollow, its edges stand nearest to the face. Leaning into a run that would go through the plate: the trunk stays as upright as that needs.
    const { at: J, Q } = this.probe!, { mid, half } = this.shield!, H = J[B.head], shell = s.shell[B.head], top = sh[1] + elbow[1] + fist[1] + mid[1] + half[1];
    // A visor or the brim of a cap comes before the face, but above the plate it is free.
    let ahead = 0;
    for (let i = 0; i < shell.length; i += 3) { const v = qrot(b, Q[B.head], [shell[i], shell[i + 1], shell[i + 2]]); if (H[1] + v[1] < top) ahead = Math.max(ahead, sn * v[0] + cs * v[2]); }
    const gap = 0.01 - ahead + sn * (sh[0] + elbow[0] + fist[0] - H[0]) + cs * (sh[2] + elbow[2] + fist[2] - H[2]);
    const lack = (0.03 - gap) * (1 - Math.max(this.open, this.aside)) / (s.radius[B.head] + s.offset[B.head][1]);
    this.bent = clamp(this.bent + clamp(lack, -0.2, 0.4) * this.up * follow(lack > 0 ? 30 : 6, dt), 0, 0.6);
    for (let k = 0; k < 3; k++) { p[o + A.hand + k] = sh[k] + elbow[k] + fist[k]; p[o + A.elbowTo + k] = elbow[k]; }
    for (let k = 0; k < 4; k++) p[o + A.turn + k] = q[k];
    p[o + A.reach] = mix(p[o + A.reach], 1, up); p[o + A.hold] = mix(p[o + A.hold], 1, up); p[P.curl] = 0.85;
    // The free arm hangs beside the plate and does not swing into it.
    if (!f.actor.name) { const r = P.arm[1], k = 0.95 * (1 - open) * (1 - p[r + A.reach]); p[r + A.swing] = mix(p[r + A.swing], -0.1, k); p[r + A.out] += 0.22 * k; p[r + A.elbow] = mix(p[r + A.elbow], 0.35, k); }
    f.busy[0] = Math.max(f.busy[0], up);
  }
  /** Foot of the stick: where it stands, where it comes from and goes to, how far it is on its way. */
  private readonly foot = { at: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0], set: false, u: 0 };
  /** Where the grip should be, and by how much the plan goes further so that the drawn hand gets there. */
  private readonly want = [0, 0, 0]; private readonly give = [0, 0, 0];
  /** 1: he leans on it, 0: carried. */
  private leans = 0;
  /** It goes with the other foot: lifted and put down together with the left one, a little ahead of that and out to the right. */
  private lean(p: Pose, dt: number) {
    const { f, foot } = this, { s, gait, intent: i } = f, long = this.length, sn = Math.sin(i.yaw), cs = Math.cos(i.yaw), left = gait.feet[0], o = P.arm[1];
    const wide = Math.abs(s.offset[B.arm[1]][0]) + 0.55 * s.upper;
    this.leans += clamp((f.actor.name || gait.run > 0.4 ? 0 : 1) - this.leans, -5 * dt, 3 * dt);
    const beside = (x: number, z: number, out: number[]) => {
      const ahead = (x - i.x) * sn + (z - i.z) * cs + 0.95 * s.thigh;
      out[0] = i.x - cs * wide + sn * ahead; out[2] = i.z + sn * wide + cs * ahead;
      out[1] = f.world.top(out[0], out[2], gait.support + 0.5 * s.thigh);
      return out;
    };
    if (!foot.set) { foot.set = true; beside(left.x, left.z, foot.at); foot.u = 0; }
    if (left.swing) {
      if (!foot.u) foot.from = foot.at.slice();
      beside(left.to[0], left.to[2], foot.to);
      foot.u = clamp(left.u, Math.max(foot.u, 0.001), 1);
      const k = ease(0, 1, foot.u);
      for (let n = 0; n < 3; n++) foot.at[n] = mix(foot.from[n], foot.to[n], k);
      foot.at[1] += Math.sin(Math.PI * foot.u) * 0.07 * long;
    } else foot.u = 0;
    const w = ease(0, 1, this.leans);
    if (w <= 0) return;
    // The hand rides with the shoulder and as high as the stick holds it.
    const sh = this.shoulder(p, 1), reach = 0.72 * (s.upper + s.fore), x = mix(sh[0] - cs * 0.25 * s.upper + sn * reach, foot.at[0], 0.3), z = mix(sh[2] + sn * 0.25 * s.upper + cs * reach, foot.at[2], 0.3), flat = Math.hypot(x - foot.at[0], z - foot.at[2]), h = Math.sqrt(Math.max(0.3, 1 - (flat / long) ** 2)) * long;
    const turn = qmul([0, 0, 0, 1], qaxis([0, 0, 0, 1], 0, 1, 0, i.yaw), qaxis(q, 1, 0, 0, -0.35)), g = qrot(c, turn, s.grip[1]), hand = [x, foot.at[1] + h, z].map((n, k) => (this.want[k] = n) + this.give[k]), elbow = [-cs * 0.35 - sn, -0.25, sn * 0.35 - cs];
    for (let k = 0; k < 3; k++) { p[o + A.hand + k] = hand[k] - g[k]; p[o + A.elbowTo + k] = elbow[k]; }
    for (let k = 0; k < 4; k++) p[o + A.turn + k] = turn[k];
    p[o + A.reach] = mix(p[o + A.reach], 1, w); p[o + A.hold] = mix(p[o + A.hold], 1, w); p[P.curl + 1] = 0.8;
    f.busy[1] = Math.max(f.busy[1], w);
  }
  /** Of the stick, from the middle of its grip. */
  private get length() { const { mid, half } = this.stick!; return mid[0] + half[0]; }

  /** After the figure is drawn: where each thing is now. */
  tick(dt: number) {
    if (this.f.mode !== 'up') this.up = this.leans = this.bent = 0;
    // The arm before the chest has not to give way to its own shirt, now or once it hangs again.
    if (this.shield && !this.shield.lost && (this.up > 0.9 || this.f.mode !== 'up')) this.f.aside.way[0].fill(0);
    if (this.load) this.back(this.load, dt);
    if (this.shield) this.fist(this.shield, 0, dt);
    if (this.stick) this.fist(this.stick, 1, dt);
  }
  private drawn(body: number) { return Array.from(this.f.drawn.subarray(body * 4, body * 4 + 4)); }
  private middle(t: Thing) { return (qrot([0, 0, 0], t.turn, t.mid) as number[]).map((n, k) => n + t.at[k]); }
  /** From here on it falls by itself. */
  private lose(t: Thing, speed: number[], spin: number[]) { t.lost = new Block(this.middle(t), t.turn.slice(), speed, spin, t.half, t.points, [0, 0, 1]); }
  private settle(t: Thing, dt: number) {
    const { X, alive } = this.f.body, { radius } = this.f.s, lost = t.lost!, near: number[][] = [];
    // Whoever is on his feet again steps over it.
    if (this.f.mode === 'fall') for (let n = 0; n < N; n++) if (alive[n]) near.push([X[n * 3], X[n * 3 + 1], X[n * 3 + 2], radius[n]]);
    // Aside is square to the line from hip to head, on the side it is on already.
    const x = X[9] - X[0], z = X[11] - X[2], l = Math.hypot(x, z) || 1, m0 = (lost.at[0] - X[6]) * z - (lost.at[2] - X[8]) * x < 0 ? -1 / l : 1 / l;
    lost.tick(dt, this.f.world, near, [m0 * z, 0, -m0 * x]);
    const m = qrot([0, 0, 0], lost.turn, t.mid);
    for (let k = 0; k < 4; k++) t.turn[k] = lost.turn[k];
    for (let k = 0; k < 3; k++) t.at[k] = lost.at[k] - m[k];
  }
  private back(t: Thing, dt: number) {
    if (t.lost) return this.settle(t, dt);
    const { f, last } = this, { s, body } = f, Q = this.drawn(B.chest);
    qmul(t.turn, Q, s.toStand[this.socket]);
    const m = qrot([0, 0, 0], t.turn, s.bind[this.socket]), front = qrot([0, 0, 0], Q, [0, 0, 1]), side = qrot([0, 0, 0], Q, [f.seed % 2 ? 1 : -1, 0, 0]);
    for (let k = 0; k < 3; k++) t.at[k] = f.skin.place[this.socket][k] - m[k];
    const now = this.middle(t);
    const low = () => { let y = 9; for (const p of t.points) y = Math.min(y, now[1] + qrot(a, t.turn, p)[1]); return y - f.world.top(now[0], now[2], now[1]); };
    // On his back between him and the ground, dead, or without a shoulder for a strap: the straps give way.
    if ((f.mode === 'fall' && ((front[1] > 0.34 && (front[1] > 0.8 || low() < 0.04)) || (f.dead && ((front[1] < -0.75 && body.X[7] - f.world.top(body.X[6], body.X[8], body.X[7]) < 0.13 * s.height) || f.since > 0.9)))) || B.arm.some(n => !body.alive[n])) {
      // From under him it is pushed out and tips over; off his back it slides down, over its edge.
      const flat = front[1] < -0.5, roll = cross([0, 0, 0], [0, 1, 0], side) as number[];
      this.lose(t, now.map((n, k) => ((n - last.load[k]) / dt) * (k === 1 ? 1 : 0.4) + side[k]), flat ? roll.map(n => 1.6 * n) : [side[0] * 0.8 + front[0], 0.5, side[2] * 0.8 + front[2]]);
    }
    last.load = now;
  }
  private fist(t: Thing, n: 0 | 1, dt: number) {
    if (t.lost) return this.settle(t, dt);
    const { f, last } = this, { s, body } = f, here = body.alive[B.hand[n]] > 0, kind = n ? 'stick' : 'shield';
    if (here) {
      const H = this.drawn(B.hand[n]), g = qrot([0, 0, 0], H, s.grip[n]), hand = f.skin.place[s.joints.indexOf(n ? 'handR' : 'handL')];
      for (let k = 0; k < 3; k++) t.at[k] = hand[k] + g[k];
      if (n) this.staff(t, dt); else this.plate(t, this.drawn(B.fore[0]), dt);
    }
    const now = this.middle(t);
    if (!here || (f.dead && f.mode === 'fall' && f.since > 0.12)) {
      const d = qrot([0, 0, 0], this.drawn(B.chest), [n ? -1 : 1, 0, 0]);
      this.lose(t, now.map((x, k) => (here ? (x - last[kind][k]) / dt : 0) + (n ? 0.6 : 1) * d[k]), [0, 0.4, 0]);
    }
    last[kind] = now;
  }
  /** Strap and grip hold it along the forearm; about that it turns as far as they let it, and is held upright. */
  private plate(t: Thing, F: Vec, dt: number) {
    const { f } = this, { mode } = f, x = qrot([0, 0, 0], F, [0, 1, 0]), z = qrot([0, 0, 0], F, [0, 0, 1]), y = cross([0, 0, 0], z, x);
    const down = mode === 'fall' || mode === 'crawl' || (mode === 'rise' && f.skin.hip[1] < 0.6 * f.s.at[0][1]);
    // A thick sleeve needs more room between the arm and the plate.
    const room = clamp(f.s.radius[B.fore[0]] - 0.052, 0, 0.04), hand = t.at.slice();
    const set = (roll: number) => {
      const cs = Math.cos(roll), sn = Math.sin(roll), up = y.map((n, k) => n * cs + z[k] * sn), out = cross([0, 0, 0], x, up);
      qbasis(t.turn, x, up, out);
      for (let k = 0; k < 3; k++) t.at[k] = hand[k] + (room + this.off) * out[k];
      return out;
    };
    const under = () => { const m = this.middle(t); let low = Infinity; for (const p of t.points) low = Math.min(low, m[1] + qrot(a, t.turn, p)[1]); return Math.max(0, f.world.top(m[0], m[2], m[1]) - low); };
    let want = Math.atan2(z[1], y[1]), rate = 14;
    const [push, most, both] = down || this.open > 0.3 ? [0, 1, 0] : this.pushed(want, x, y, z, hand);
    this.tilt += (push - this.tilt) * follow(push > this.tilt || most < this.tilt ? 40 : 5, dt);
    want -= this.tilt;
    this.off += (both - this.off) * follow(both > this.off ? 40 : 6, dt);
    if (down) {
      // On the ground it lies over the arm the way that keeps its edges out of the ground, and its back to him.
      const { X } = f.body, now = this.roll ?? 0;
      let best = Infinity;
      for (let n = 0; n < 24; n++) {
        const roll = (n * Math.PI) / 12, out = set(roll), m = this.middle(t), deep = under(), from = unit([m[0] - X[6], m[1] - X[7], m[2] - X[8]]), cost = 8 * deep + 0.5 * (1 - out[0] * from[0] - out[1] * from[1] - out[2] * from[2]) + 0.6 * Math.abs(wrap(roll - (this.flat ?? now)));
        if (cost < best) { best = cost; want = roll; }
      }
      // The ground turns it quicker than he does.
      this.flat = want; set(now); rate = under() > 0.02 ? 30 : 9;
    }
    if (!down) this.flat = undefined;
    if (this.roll === undefined || down || (!this.open && Math.hypot(y[1], z[1]) > 0.3)) {
      const way = wrap(want - (this.roll ?? 0));
      this.roll = (this.roll ?? 0) + way * (this.roll === undefined ? 1 : follow(rate, dt));
    }
    set(this.roll);
    // Arm and body turn quicker than a thing of that weight: in a fall it lags behind in its strap, and the ground alone turns it at once.
    if (mode === 'up') this.slack = Math.max(0, this.slack - 3 * dt);
    else this.slack = 1;
    if (this.slack > 0 && this.turned) {
      const to = t.turn.slice(), d = Math.min(1, Math.abs(to[0] * this.turned[0] + to[1] * this.turned[1] + to[2] * this.turned[2] + to[3] * this.turned[3])), way = 2 * Math.acos(d), pace = (mode === 'up' ? 5 / this.slack : 5) * dt;
      if (way > pace) {
        for (let k = 1; k < 4; k++) { qslerp(t.turn, this.turned, to, Math.min(1, (pace * k) / way)); qnorm(t.turn); if (under() < 0.02) break; }
      }
    }
    this.turned = t.turn.slice();
  }
  /** The angle at which the plate, held at `hand`, is clear of everything behind its lower half; its top goes back no further than the face. */
  private pushed(roll: number, x: Vec, y: Vec, z: Vec, hand: Vec) {
    const { s, drawn, skin } = this.f, { mid, half } = this.shield!, cs = Math.cos(roll), sn = Math.sin(roll), up = [0, 1, 2].map(k => y[k] * cs + z[k] * sn), out = cross([0, 0, 0], x, up);
    let most = 0, least = 0.5;
    for (const n of behind) if (this.f.body.alive[n]) {
      const Q = drawn.subarray(n * 4, n * 4 + 4), J = skin.place[s.joints.indexOf(joint[n])], shell = s.shell[n];
      for (let i = 0; i < shell.length; i += 3) {
        const p = qrot(a, Q, [shell[i], shell[i + 1], shell[i + 2]]), dx = p[0] + J[0] - hand[0], dy = p[1] + J[1] - hand[1], dz = p[2] + J[2] - hand[2];
        const l = dx * x[0] + dy * x[1] + dz * x[2] - mid[0], high = dx * up[0] + dy * up[1] + dz * up[2];
        if (Math.abs(l) > half[0] || high > half[1] + mid[1] || high < mid[1] - half[1]) continue;
        // It is bent like a piece of a barrel: nearest to him at its sides.
        const ahead = dx * out[0] + dy * out[1] + dz * out[2] - 0.06 + 1.9 * l * l;
        if (n === B.head) { if (high > 0.1) least = Math.min(least, Math.atan2(-ahead - 0.06, high)); }
        else if (high < -0.1) most = Math.max(most, Math.atan2(ahead, -high));
      }
    }
    const top = Math.max(0, least);
    return [Math.min(most, top), top, clamp(0.25 * (most - least), 0, 0.05)];
  }
  /** From the fist to where its foot stands; carried, it hangs from the hand, a little behind him. */
  private staff(t: Thing, dt: number) {
    const { f, foot, give, want } = this, { yaw } = f.intent, w = f.mode === 'up' ? ease(0, 1, this.leans) : 0, sn = Math.sin(yaw), cs = Math.cos(yaw), hang = [-0.45 * sn - 0.12 * cs, -0.88, 0.12 * sn - 0.45 * cs], to = unit(foot.at.map((n, k) => n - t.at[k]));
    for (let k = 0; k < 3; k++) give[k] = w < 0.9 ? give[k] * (1 - follow(8, dt)) : clamp(give[k] + (want[k] - t.at[k]) * follow(10, dt), -0.08, 0.08);
    const x = unit(hang.map((n, k) => mix(n, to[k], w))), z = unit(cross([0, 0, 0], x, [sn, 0, cs]));
    qbasis(t.turn, x, cross([0, 0, 0], z, x), z);
  }
}
