// Arms keep a hanging hand off the own shirt, trousers, skirt or bag: the clothes are measured once, the arm gives way as far as the hand needs and no further.
import { clamp, ease, follow, mix, qrot } from './math';
import { A, P, type Pose } from './pose';
import { B, closed, type Skeleton } from './skeleton';

const round = 24, high = 0.03;
/** How far the clothes stand out round belly, hip and thighs: for each height and direction seen from the joint, standing. */
export type Outline = { body: number; low: number; far: Float64Array; /** The furthest of each height. */ most: Float64Array; all: number }[];

/** `clouds`: all skin and cloth by the body that carries it, against its joint; what swings, as it hangs. */
export function outline(clouds: number[][][]): Outline {
  return [B.hip, B.belly, ...B.leg].filter(b => clouds[b].length).map(b => {
    const ys = clouds[b].map(p => p[1]), low = Math.min(...ys), rows = Math.floor((Math.max(...ys) - low) / high) + 1, far = new Float64Array(rows * round);
    // A point at the edge of a height counts for the next one as well: a hem ends where it ends, not at the grid.
    for (const p of clouds[b]) for (const by of [-0.025, 0, 0.025]) {
      const i = clamp(Math.floor((p[1] + by - low) / high), 0, rows - 1) * round + (Math.floor((Math.atan2(p[0], p[2]) / Math.PI / 2 + 1) * round) % round);
      far[i] = Math.max(far[i], Math.hypot(p[0], p[2]));
    }
    // A plain stretch of cloth has points far apart: up and down it goes on straight from one to the next, and down a thigh a little beyond the last one, to where the shin begins.
    for (let k = 0; k < round; k++) {
      const known = Array.from({ length: rows }, (_, r) => r).filter(r => far[r * round + k]);
      known.forEach((r, i) => {
        const to = known[i + 1] ?? r;
        if (to - r < 6) for (let n = r + 1; n < to; n++) far[n * round + k] = mix(far[r * round + k], far[to * round + k], (n - r) / (to - r));
      });
      if (b >= B.leg[0] && known.length) for (let n = Math.max(0, known[0] - 3); n < known[0]; n++) far[n * round + k] = far[known[0] * round + k];
    }
    // Where no point of the net falls, or only one of the lining, the cloth goes on between its neighbours.
    for (let r = 0; r < rows; r++) {
      const was = far.slice(r * round, (r + 1) * round), next = (k: number, d: number) => { for (let n = 1; n < 4; n++) { const x = was[(k + d * n + round * 4) % round]; if (x) return x; } return 0; };
      for (let k = 0; k < round; k++) { const a = next(k, 1), z = next(k, -1); if (a && z) far[r * round + k] = Math.max(was[k], (a + z) / 2); }
    }
    for (let i = round; i < far.length - round; i++) if (far[i - round] && far[i + round]) far[i] = Math.max(far[i], (far[i - round] + far[i + round]) / 2);
    const most = Float64Array.from({ length: rows }, (_, r) => Math.max(...far.subarray(r * round, (r + 1) * round)));
    return { body: b, low, far, most, all: Math.max(...most) };
  });
}

export class Aside {
  /** How far each arm gives way, to the outside and forwards. */
  readonly way = [[0, 0], [0, 0]];
  /** Deepest point of each hand in the clothes as last drawn, metres; below zero it is free by that much. */
  readonly deep = [-1, -1];
  private readonly push = [0, 0, 0];
  /** The points of the hand looked at, as it is turned, from its wrist. */
  private readonly hung: Float64Array;
  private readonly skin: Float64Array[];
  private readonly curl = [-1, -1];
  /** Furthest skin of each hand from its joint, and where it was deepest last time: which part of the outline, which point. */
  private readonly span = [0, 0];
  /** Seconds for which a hand is surely free. */
  private readonly free = [0, 0];
  private readonly up = [0, 0];
  /** Seconds since it set off for a walk. */
  private readonly under = [0, 0];
  /** The same as drawn: standing, the arm follows softly, or it would tremble whenever another point of the hand is the deepest. */
  readonly soft = [[0, 0], [0, 0]];
  /** Rad per second it gives way with: it takes up speed, or the hand would jump where the cloth is first asked for. */
  private readonly pace = [0, 0];
  private readonly last = [[-1, 0], [-1, 0]];
  /** Just put into the world, nobody has seen its arms yet: they are out of the clothes in the first moment, however far that is. */
  private readonly news = [10, 10];
  private readonly at: Record<number, number>;
  private readonly fore: number[];
  /** With short arms beside a wide belly the hand hangs free while the forearm is in the body: how deep, metres. Only then the forearm has to be kept out as well, by up to its own half thickness. */
  readonly stout: number;
  /** How much further out such arms hang: they start with that. */
  readonly rest: number;
  constructor(private readonly s: Skeleton) {
    this.fore = [0, 1].map(a => s.joints.indexOf(a ? 'foreArmR' : 'foreArmL'));
    // Standing, for each angle to the outside: how deep a stretch of the arm is in the body, `a` to `b` metres down from the shoulder.
    const top = s.at[B.arm[0]], long = s.upper + s.fore, side = (y: number) => {
      let m = 0;
      for (const { body: b, low, far, most } of s.outline) {
        const r = Math.floor((y - s.at[b][1] - low) / high), leg = b >= B.leg[0];
        if (r >= 0 && r < most.length) for (const k of leg ? (s.at[b][0] > 0 ? [5, 6] : [17, 18]) : [5, 6, 17, 18]) m = Math.max(m, far[r * round + k] + (leg ? Math.abs(s.at[b][0]) : 0));
      }
      return m;
    }, inside = (out: number, a: number, b: number) => {
      let d = -1;
      for (let t = a; t <= b; t += 0.01) d = Math.max(d, side(top[1] - t * Math.cos(out)) - Math.abs(top[0]) - t * Math.sin(out));
      return d;
    }, clear = (a: number, b: number, thick: number) => { let out = 0; while (out < 1.2 && inside(out, a, b) + thick > 0) out += 0.01; return out; };
    const deep = inside(clear(long + 0.02, long + 0.5 * s.fore, 0.02), s.upper, s.upper + 0.75 * s.fore);
    this.stout = deep > 0.03 * s.height ? deep : 0;
    this.rest = this.stout ? Math.max(0, clear(s.upper, s.upper + 0.75 * s.fore, 0) - 0.16) : 0;
    for (const w of [...this.way, ...this.soft]) w[0] = this.rest;
    this.skin = s.palms.map(h => new Float64Array(h.skin.length));
    this.hung = new Float64Array(Math.max(...s.palms.map(h => h.skin.length)));
    this.at = Object.fromEntries([['hip', B.hip], ['torso', B.belly], ['legL', B.leg[0]], ['legR', B.leg[1]], ['handL', B.hand[0]], ['handR', B.hand[1]]].map(([n, b]) => [b, s.joints.indexOf(n as string)]));
  }
  /** Deepest point of a drawn hand: `turn` four numbers a body, `place` of every joint of the skin, `curl` how far its fingers are closed. */
  look(a: number, turn: ArrayLike<number>, place: number[][], curl: number, dt: number) {
    // So far away, holding or aiming something, that it cannot have come near the cloth since, at four metres a second.
    if ((this.free[a] -= dt) > 0) return this.deep[a];
    const { s, push } = this, h = B.hand[a], skin = this.skin[a];
    if (Math.abs(curl - this.curl[a]) > 0.03) { closed(s.palms[a], (this.curl[a] = curl), skin); this.span[a] = Math.sqrt(skin.reduce((m, _, i) => (i % 3 ? m : Math.max(m, skin[i] ** 2 + skin[i + 1] ** 2 + skin[i + 2] ** 2)), 0)) + 1e-6; }
    const o = h * 4, qx = turn[o], qy = turn[o + 1], qz = turn[o + 2], qw = turn[o + 3], hand = place[this.at[h]], last = this.last[a], span = this.span[a], { hung } = this;
    let most = -1, sure = -1, hangs = false;
    // First the point that was deepest last time: hardly another can come near it, so the search over all is short. It finds the same as without.
    for (let first = last[0] < 0 ? 0 : 1; first >= 0; first--) for (let n = first ? last[0] : 0; n < (first ? last[0] + 1 : s.outline.length); n++) {
      const { body: b, low, far, most: wide, all } = s.outline[n], e = b * 4, bx = -1 * turn[e], by = -1 * turn[e + 1], bz = -1 * turn[e + 2], bw = turn[e + 3], from = place[this.at[b]], ox = hand[0] - from[0], oy = hand[1] - from[1], oz = hand[2] - from[2];
      if (!first) {
        // The whole hand beside this part, further than its widest place.
        const tx = 2 * (by * oz - bz * oy), ty = 2 * (bz * ox - bx * oz), tz = 2 * (bx * oy - by * ox), x = ox + bw * tx + by * tz - bz * ty, y = oy + bw * ty + bz * tx - bx * tz, z = oz + bw * tz + bx * ty - by * tx, reach = all - sure + span;
        if (reach <= 0 || x * x + z * z > reach * reach || y + span < low || y - span > low + wide.length * high) continue;
      }
      // The hand as it hangs, the same beside every part: turned once.
      if (first || !hangs) for (let i = first ? last[1] : 0, end = first ? i + 3 : skin.length; i < end; i += 3) {
        const x = skin[i], y = skin[i + 1], z = skin[i + 2], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
        hung[i] = x + qw * tx + qy * tz - qz * ty; hung[i + 1] = y + qw * ty + qz * tx - qx * tz; hung[i + 2] = z + qw * tz + qx * ty - qy * tx;
      }
      hangs ||= !first;
      // Some hundred points for each part: written out, and the way round is only asked for where the cloth may reach.
      for (let i = first ? last[1] : 0, end = first ? i + 3 : skin.length; i < end; i += 3) {
        const px = hung[i] + ox, py = hung[i + 1] + oy, pz = hung[i + 2] + oz;
        const ux = 2 * (by * pz - bz * py), uy = 2 * (bz * px - bx * pz), uz = 2 * (bx * py - by * px), down = Math.floor((py + bw * uy + bz * ux - bx * uz - low) / high), row = Math.max(0, down);
        // The folds of a knee hang a little below the part that carries them.
        if (down < -2 || row >= wide.length) continue;
        const sx = px + bw * ux + by * uz - bz * uy, sz = pz + bw * uz + bx * uy - by * ux, reach = wide[row] - sure;
        if (reach <= 0 || sx * sx + sz * sz > reach * reach) continue;
        const l = Math.hypot(sx, sz), at = (Math.atan2(sx, sz) / Math.PI / 2 + 1) * round - 0.5, k = Math.floor(at), f = at - k, near = far[row * round + (k % round)], next = far[row * round + ((k + 1) % round)];
        if (!near || !next) continue;
        const d = near + (next - near) * f - l;
        if (first) sure = Math.max(sure, d - 1e-9);
        else if (d > most) { most = d; sure = Math.max(sure, d - 1e-9); last[0] = n; last[1] = i; qrot(push, turn4(turn, b), [sx / (l || 1), 0, sz / (l || 1)]); }
      }
    }
    this.free[a] = Math.min(0.07, (-most - 0.06) / 4);
    return (this.deep[a] = most);
  }
  private thick(a: number) { return Math.min(this.stout, 0.7 * this.s.radius[B.fore[a]]); }
  /** The forearm of a stout one, from the elbow down: deeper than the hand it is what the arm gives way for. */
  sleeve(a: number, turn: ArrayLike<number>, place: number[][]) {
    if (!this.stout) return;
    const { s, push } = this, e = place[this.fore[a]], h = place[this.at[B.hand[a]]], v = [0, 0, 0], thick = this.thick(a);
    for (const { body: b, low, far, most } of s.outline) if (b === B.hip || b === B.belly) for (let u = 0; u < 1; u += 0.25) {
      const from = place[this.at[b]], t = turn4(turn, b), back = [-t[0], -t[1], -t[2], t[3]];
      qrot(v, back, [0, 1, 2].map(i => e[i] + (h[i] - e[i]) * u - from[i]));
      const row = Math.floor((v[1] - low) / high);
      if (row < 0 || row >= most.length) continue;
      const l = Math.hypot(v[0], v[2]) || 1, d = far[row * round + (Math.floor((Math.atan2(v[0], v[2]) / Math.PI / 2 + 1) * round) % round)] + thick - l;
      if (d > this.deep[a]) { this.deep[a] = d; qrot(push, turn4(turn, b), [v[0] / l, 0, v[2] / l]); }
    }
  }
  /** Gives way in the plan `p`; `share` of it for an arm that has something else to do, `yaw` where the body faces, `go` how much it is under way: then the hand passes in front of the widest part, or beside it when the arms swing `freely`. In a `run` only the cloth itself counts. */
  write(p: Pose, a: number, share: number, yaw: number, go: number, run: number, freely: boolean, dt: number) {
    const way = this.way[a], o = P.arm[a], arm = this.s.upper + this.s.fore, { push } = this;
    // Hands on the hips are meant to touch: they come to rest at the side, just not in it.
    const beside = freely ? go * (1 - run) : 0, hips = ease(0.7, 1.1, p[o + A.out]), d = this.deep[a] + (0.02 * arm - 0.003) * (1 - 0.6 * beside) + (freely ? 0 : 0.025) * go * (1 - run) + 0.002 * hips;
    // Setting off, the elbows go out before the first swing: what the cloth asks for would come too late.
    const sets = go > 0 && run > 0 && run < 0.98;
    if (sets && way[0] < 0.32) way[0] += (0.32 - way[0]) * follow(14, dt);
    // And the forearms come up: the first strides are low ones, their thighs rise to where a hanging hand is.
    this.up[a] += ((sets ? 1 : 0) - this.up[a]) * follow(sets ? 14 : go ? 5 : 10, dt);
    // A hand already brushing cloth on the forward swing needs a little more lift.
    const lift = sets && freely ? 0.1 * ease(0, 0.04, this.deep[a]) * ease(-0.15, 0, p[o + A.swing]) : 0;
    p[o + A.elbow] += Math.max(0, 1.5 + lift - p[o + A.elbow]) * this.up[a] * share;
    // A hanging hand may already have crossed the cloth by the time it starts to move away.
    if (!freely && !go && !this.pace[a]) this.pace[a] = 30 * dt * ease(0.06, 0.12, way[1]) * ease(0, 0.004, this.deep[a]);
    this.pace[a] = d > 0 ? Math.min(run > 0 ? 10 : 4, this.pace[a] + (run > 0 ? 600 : 40) * dt) : Math.max(0, this.pace[a] - 50 * dt);
    if (this.news[a] > 0) { this.news[a]--; this.pace[a] = 12; }
    // Swinging freely in a walk it gives way to the side only: pushed ahead, both hands would grope in front of the body.
    way[1] *= 1 - beside * follow(6, dt);
    // Setting off for a walk as well: room for the first pass, from the second on it knows what it needs.
    this.under[a] = beside > 0 ? this.under[a] + dt : 0;
    if (beside > 0 && this.under[a] < 0.3 && way[0] < 0.3) way[0] += (0.3 - way[0]) * follow(10, dt);
    if (share < 0.02) way[0] = way[1] = 0;
    else if (d > 0) {
      // Out of the cloth at the pace of an arm, rather ahead than to the side: arms that stand off look like wings. Not in a run, or the front hand comes up to the mouth.
      const ahead = 0.5 * (1 - run) * (1 - hips) * (1 - beside) * (1 - ease(0.35, 0.45, way[1]));
      const sn = Math.sin(yaw), cs = Math.cos(yaw), out = (push[0] * cs - push[2] * sn) * (a ? -1 : 1), on = push[0] * sn + push[2] * cs, k = Math.min((d / arm) * (2 - beside), this.pace[a] * dt);
      way[0] = clamp(way[0] + k * Math.max(out - ahead, 0.3 + 0.5 * beside), 0, 0.5 + this.rest); way[1] = clamp(way[1] + k * (on + ahead) * (1 - beside), -0.3, 0.45);
    } else {
      // Back slowly, and only where there is room: an arm that goes to and fro would tremble at the cloth.
      const k = 1 - Math.min(1, (0.4 + 0.4 * run) * dt) * ease(0.006, 0.03, -d);
      way[0] *= k; way[1] *= k;
    }
    const soft = this.soft[a], f = follow(8 + 400 * Math.max(run, beside), dt);
    for (let k = 0; k < 2; k++) soft[k] += (way[k] - soft[k]) * (way[k] > soft[k] ? Math.max(f, follow(120, dt)) : f);
    // What it needs to pass the hip, the palm to the thigh, it takes beside and behind the body only: ahead of it the arm hangs in again.
    const rest = Math.min(soft[0], this.rest), wide = rest + (soft[0] - rest) * (1 - 0.7 * beside * ease(0.22, 0.6, p[o + A.swing] + 0.5 * p[o + A.elbow]));
    p[o + A.roll] += 0.45 * beside * share;
    p[o + A.out] += wide * share; p[o + A.swing] += (soft[1] + 0.5 * go * (1 - 0.7 * run) * (1 - beside) * soft[0]) * share;
  }
}
const four = [0, 0, 0, 1];
function turn4(turn: ArrayLike<number>, b: number) { for (let k = 0; k < 4; k++) four[k] = turn[b * 4 + k]; return four; }
