// Everything that hangs, swings or wobbles on a figure. Plain arrays, fixed tick, no allocation while running.
//
// A chain is a row of points. Each one wants to be where the part before it (hair, ribbons) or the skin around it (skirts) says,
// is pulled there by a spring that cannot blow up, keeps its length, stays out of the bodies and the ground (skirts: skirt.ts). Speeds come from
// the places afterwards, so a stop, a turn or a blow travels down the chain by itself.
import type { World } from '../core/world';
import { shod } from './shoe';
import { Skirt } from './skirt';
import { sacks, swings, wobbles, type Swing, type Wobble } from './tune';

export type Spec = {
  figure: string;
  /** Joints the figure had before: everything after them is ours. */
  joints: number;
  chains: { name: string; look: string; parent: number; joints: number[]; nodes: number[][]; /** Weights of each node on the old skeleton; one entry: only the root. */ follow?: [number, number][][]; hits?: string[];
    /** Lies on other cloth: what carries the cloth under each point, and which way is out. */
    over?: { by: [number, number][]; /** The soft part that lifts it (breath), and its share. */ soft?: [number, number]; out: number[] }[] }[];
  blobs: { name: string; look: string; joint: number; parent: number; at: number[]; /** Round trunks: metres it sinks when the trunk lies, and which side of the body it is on (0: front). */ sag?: number; side?: number }[];
  /** Oval posts: middle, axes (side, along, front) in the bind pose, half length and radii. */
  solids: { name: string; joint: number; at: number[]; axes: number[][]; half: number; wide: number; deep: number }[];
  /** Which columns of a skirt are neighbours: [a, b, number]. For tools; the simulation goes by the order of the names. */
  links: number[][];
};
/** The skeleton as the motion core draws it. `world`: turn since the bind pose, `place`: where each joint is, `local`: turns the bones get. */
export type Bones = { bind: number[][]; parents: number[]; world: number[][]; place: number[][]; local: Float64Array };
type Chain = { tune: Swing; parent: number; joints: Int32Array; first: number; n: number; ring: boolean; over: boolean; hits: Int32Array; alive: boolean; /** Turn of its parent one tick ago. */ was: Float64Array; /** Speed of its root, smoothed: the air it moves through. */ way: Float64Array; /** Away from the head it lies on, bind pose. */ away?: number[] };
/** Between the cloth it lies on and a body that presses on it, as in the lap of someone who squats, a sash has no free place: it goes this share of the way back out of the cloth. */
const squeezed = 0.85;
const flat = (n: number) => new Float64Array(n);

export class Secondary {
  /** Shift of joints in their parent's axes, metres, three numbers per joint: only blobs and the pack have one. */
  readonly move: Float64Array;
  readonly moved: Int32Array;
  /** Wind in m/s, and an extra shift for blobs in the parent's axes (breath): three numbers each. */
  readonly wind = [0, 0, 0];
  readonly push: Float64Array;
  readonly blob = new Map<string, number>();
  /** 0 all of it, 1 the long parts only and no bodies, 2 nothing. */
  level = 0;
  /** How much the bodies push, 0 to 1: when the level changes they come and go within 0.4 s, or cloth would leap off the legs. */
  private full = 1;
  readonly chains: Chain[] = [];
  /** Where each point is, three numbers a point. */
  readonly X: Float64Array; private readonly V: Float64Array; private readonly T: Float64Array;
  /** Bind place of each point, step from the one before, its length, turn of each joint. */
  private readonly rest: Float64Array; private readonly arm: Float64Array; private readonly long: Float64Array; private readonly F: Float64Array;
  /** Four joints and weights that carry a point. */
  private readonly who: Int32Array; private readonly share: Float64Array;
  private readonly clear: Float64Array;
  /** The cloth under a point: carrying joints, weights, way out. */
  private readonly bed: Int32Array; private readonly bedShare: Float64Array; private readonly out: Float64Array; private readonly lift: Int32Array; private readonly liftShare: Float64Array;
  private readonly solids: { joint: number; at: Float64Array; M: Float64Array; half: number; wide: number; deep: number; /** Bind to world, this tick. */ m: Float64Array; c: Float64Array; r: number; on: boolean; stump?: boolean }[];
  private readonly soft: { tune: Wobble; joint: number; parent: number; at: Float64Array; x: Float64Array; v: Float64Array; t: Float64Array; /** Where it is carried, without its sag. */ c: Float64Array; sag: number; side: number }[] = [];
  private readonly size: number;
  /** Cloth that goes all round has a solver of its own. */
  private readonly skirts: Skirt[] = [];
  private fresh = true;
  /** Ticks without a movement worth the name; asleep above 40, until a root moves. */
  private quiet = 0;
  /** Ticks since a root last moved: then what touches something also sticks to it. */
  private lying = 0;
  /** How far cords on someone dead have come to rest, 0 to 1. */
  private rests = 0;
  /** How far a piece of a cord is gathered, as a share of its length. */
  private readonly short: Float64Array;
  /** Joints of hair and cloth, and how they lay when all fell asleep: turn, turn in the world, place. The body writes them anew as long as it stirs itself. */
  private readonly own: Int32Array; private readonly kept: Float64Array;
  /** Set for the dead: cloth that touches sticks, and two seconds after the body lies still it is left alone. */
  limp = false;
  private readonly o = flat(4);
  readonly spec: Spec;
  constructor(told: Spec, private readonly b: Bones) {
    const spec = (this.spec = shod(told, b));
    const total = spec.chains.reduce((n, c) => n + c.nodes.length, 0), J = b.bind.length;
    this.size = Math.max(...b.bind.map(p => p[1])) / 1.3;
    this.X = flat(total * 3); this.V = flat(total * 3); this.T = flat(total * 3); this.rest = flat(total * 3); this.arm = flat(total * 3); this.long = flat(total); this.F = flat(total * 4);
    this.short = flat(total).fill(1);
    this.who = new Int32Array(total * 4); this.share = flat(total * 4);
    this.bed = new Int32Array(total * 4); this.bedShare = flat(total * 4); this.out = flat(total * 3); this.lift = new Int32Array(total); this.liftShare = flat(total);
    this.solids = spec.solids.map(s => ({ heel: /^foot[LR]$/.test(s.name), joint: s.joint, at: Float64Array.from(s.at), M: Float64Array.from(s.axes.flat()), half: s.half, wide: s.wide, deep: s.deep, m: flat(9), c: flat(3), r: Math.hypot(s.half + Math.min(s.wide, s.deep), Math.max(s.wide, s.deep)), on: true }));
    this.clear = flat(total * this.solids.length).fill(1);
    let at = 0;
    for (const c of spec.chains) {
      // With a bed the cloth itself is known: the rough posts under it would only push a cord aside.
      const tune = swings[c.look], hits = c.over && tune.cling ? [] : c.hits ?? tune.hits ?? [], n = c.nodes.length;
      this.chains.push({ tune, parent: c.parent, joints: Int32Array.from(c.joints), first: at, n, ring: (c.follow?.length ?? 0) > 1, over: !!c.over, hits: Int32Array.from(hits.map(h => spec.solids.findIndex(s => s.name === h)).filter(i => i >= 0)), alive: true, was: flat(4), way: flat(3) });
      for (let i = 0; i < n; i++, at++) {
        const p = c.nodes[i], q = c.nodes[Math.max(0, i - 1)];
        for (let k = 0; k < 3; k++) { this.rest[at * 3 + k] = p[k]; this.arm[at * 3 + k] = p[k] - q[k]; }
        this.long[at] = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        const f = c.follow?.[i] ?? [[c.parent, 1]];
        for (let k = 0; k < 4; k++) { this.who[at * 4 + k] = f[k]?.[0] ?? 0; this.share[at * 4 + k] = f[k]?.[1] ?? 0; }
        const bed = c.over?.[i];
        if (bed) { for (let k = 0; k < 4; k++) { this.bed[at * 4 + k] = bed.by[k]?.[0] ?? 0; this.bedShare[at * 4 + k] = bed.by[k]?.[1] ?? 0; } this.out.set(bed.out, at * 3); if (bed.soft) { this.lift[at] = bed.soft[0]; this.liftShare[at] = bed.soft[1]; } }
        // What touches in the bind pose may go on touching: no part is thrown out of where the artist put it.
        this.solids.forEach((s, k) => {
          const d = [0, 1, 2].map(x => p[x] - s.at[x]), l = [0, 1, 2].map(a => d[0] * s.M[a * 3] + d[1] * s.M[a * 3 + 1] + d[2] * s.M[a * 3 + 2]), r = tune.thick * this.size, y = Math.max(0, Math.abs(l[1]) - s.half);
          this.clear[at * this.solids.length + k] = Math.min(1, Math.sqrt((l[0] / (s.wide + r)) ** 2 + (l[2] / (s.deep + r)) ** 2 + (y / (Math.min(s.wide, s.deep) + r)) ** 2) * 0.97);
        });
      }
    }
    // Hair that lies on the head: away from the middle of all its locks is out.
    for (const c of this.chains) if (c.tune.outside && c.n > 1) {
      const all = this.chains.filter(o => o.tune.outside && o.parent === c.parent), tip = (c.first + c.n - 1) * 3, mid = (k: number) => all.reduce((t, o) => t + this.rest[(o.first + o.n - 1) * 3 + k], 0) / all.length, x = this.rest[tip] - mid(0), z = this.rest[tip + 2] - mid(2), l = Math.hypot(x, z);
      if (l > 0.02) c.away = [x / l, 0, z / l];
    }
    // Rings: columns whose names differ only in their number.
    const rings = new Map<string, Chain[]>();
    spec.chains.forEach((c, i) => { if (!this.chains[i].ring) return; const n = c.name.replace(/\d+$/, ''); (rings.get(n) ?? rings.set(n, []).get(n)!).push(this.chains[i]); });
    for (const list of rings.values()) this.skirts.push(new Skirt({
      tune: list[0].tune, parent: list[0].parent, first: list.map(c => c.first), levels: list[0].n, joints: list.map(c => c.joints),
      X: this.X, V: this.V, T: this.T, rest: this.rest, long: this.long, carry: (o, i) => this.carry(o, 0, this.rest, i * 3, this.who, this.share, i * 4),
    }, b, [...list[0].hits].map(h => this.solids[h]), this.size));
    // A belly that stands out further than a stout one's is one heavy sack: slower, further, and its sides go with it.
    const paunch = spec.blobs.find(s => s.look === 'belly'), sack = paunch ? Math.min(1, Math.max(0, ((paunch.at[2] - b.bind[paunch.parent][2]) / this.size - 0.215) / 0.05)) : 0;
    const heavy = (look: string): Wobble => { const t = wobbles[look], u = sacks[look], go = (a: number, z: number) => a + sack * (z - a); return !sack || !u ? t : { hz: go(t.hz, u.hz), damping: go(t.damping, u.damping), heavy: go(t.heavy, u.heavy), most: go(t.most, u.most) }; };
    const soft = (look: string, joint: number, p: number[], name: string, sag = 0, side = 0) => { this.blob.set(name, this.soft.length); this.soft.push({ tune: heavy(look), joint, parent: b.parents[joint], at: Float64Array.from(p), x: flat(3), v: flat(3), t: flat(3), c: flat(3), sag, side }); };
    for (const s of spec.blobs) soft(s.look, s.joint, s.at, s.name, s.sag, s.side);
    for (const c of spec.chains) if (c.look === 'pack') soft('pack', c.joints[0], b.bind[c.joints[0]], 'pack');
    this.push = flat(this.soft.length * 3);
    this.own = Int32Array.from(this.chains.flatMap(c => [...c.joints])); this.kept = flat(this.own.length * 11);
    this.move = flat(J * 3);
    // Cords gather: their joints after the first shift as well.
    this.moved = Int32Array.from([...this.soft.map(s => s.joint), ...this.chains.filter(c => c.over && c.tune.cling).flatMap(c => [...c.joints].slice(1))]);
  }
  /** After a jump of the figure: everything hangs still where it belongs. */
  reset() { this.fresh = true; }
  /** A part of the body is gone: `gone(joint)` says which. `cut`: where the blade went through a limb, bind pose; what is left of it still holds the cloth off. */
  lose(gone: (joint: number) => boolean, cut: (joint: number) => number[] | undefined = () => undefined) {
    for (const c of this.chains) c.alive = !gone(c.parent);
    for (const k of this.skirts) k.alive = !gone(k.net.parent);
    this.solids.forEach((s, i) => {
      const was = this.spec.solids[i], end = gone(s.joint) ? cut(s.joint) : undefined, axis = was.axes[1], along = (p: number[]) => axis[0] * (p[0] - was.at[0]) + axis[1] * (p[1] - was.at[1]) + axis[2] * (p[2] - was.at[2]);
      s.on = !gone(s.joint) || !!end; s.stump = !!end; s.half = was.half; s.at.set(was.at);
      if (!end) return;
      // The stump: from the end at the joint to the blade.
      const root = along(this.b.bind[s.joint]) < along(end) ? -was.half : was.half, last = Math.max(-was.half, Math.min(was.half, along(end))), middle = (root + last) / 2;
      s.half = Math.max(0.005, Math.abs(last - root) / 2);
      for (let k = 0; k < 3; k++) s.at[k] += axis[k] * middle;
    });
  }
  /** Where a place of the bind pose is now, carried by up to four joints. */
  private carry(o: Float64Array, at: number, p: Float64Array, i: number, who: Int32Array, share: Float64Array, w: number) {
    const { world, place, bind } = this.b;
    let x = 0, y = 0, z = 0;
    for (let k = w; k < w + 4; k++) {
      const s = share[k];
      if (s === 0) continue;
      const j = who[k], q = world[j], a = place[j], b = bind[j], vx = p[i] - b[0], vy = p[i + 1] - b[1], vz = p[i + 2] - b[2], qx = q[0], qy = q[1], qz = q[2], qw = q[3], tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
      x += s * (a[0] + vx + qw * tx + qy * tz - qz * ty); y += s * (a[1] + vy + qw * ty + qz * tx - qx * tz); z += s * (a[2] + vz + qw * tz + qx * ty - qy * tx);
    }
    o[at] = x; o[at + 1] = y; o[at + 2] = z;
  }
  /** Takes a chain along with its parent, by a share: that much of the parent's movement it does not feel. `o`: its root now. */
  private along(c: Chain, q: ArrayLike<number>, o: Float64Array, share: number) {
    const { X, T, turned } = this, w = c.was, f = c.first * 3, d = this.d, ax = X[f], ay = X[f + 1], az = X[f + 2];
    d[0] = q[0] * w[3] - q[3] * w[0] - q[1] * w[2] + q[2] * w[1]; d[1] = q[1] * w[3] - q[3] * w[1] - q[2] * w[0] + q[0] * w[2]; d[2] = q[2] * w[3] - q[3] * w[2] - q[0] * w[1] + q[1] * w[0]; d[3] = q[3] * w[3] + q[0] * w[0] + q[1] * w[1] + q[2] * w[2];
    for (let k = 0; k < 2; k++) for (let P = k ? T : X, i = f + 3; i < f + c.n * 3; i += 3) {
      turn(turned, 0, d, P[i] - ax, P[i + 1] - ay, P[i + 2] - az);
      P[i] += (o[0] + turned[0] - P[i]) * share; P[i + 1] += (o[1] + turned[1] - P[i + 1]) * share; P[i + 2] += (o[2] + turned[2] - P[i + 2]) * share;
    }
  }
  private readonly d = flat(4); private readonly turned = flat(4);
  step(dt: number, ground: World) {
    if (this.level > 1) return;
    const { X, V, T, F, rest, arm, long, who, share, o } = this, { world, place, bind, local } = this.b, to = this.level === 0 ? 1 : 0, air = this.wind;
    this.full = this.fresh ? to : this.full < to ? Math.min(to, this.full + dt / 0.4) : Math.max(to, this.full - dt / 0.4);
    const near = this.full > 0, firm = this.full * this.full * (3 - 2 * this.full);
    if (this.quiet > 40 || (this.limp && this.lying > 120)) {
      let calm = !this.fresh && air[0] === 0 && air[1] === 0 && air[2] === 0;
      for (let i = 0; calm && i < this.chains.length; i++) {
        const c = this.chains[i], f = c.first * 3;
        if (!c.alive) continue;
        this.carry(o, 0, rest, f, who, share, c.first * 4);
        calm = (o[0] - X[f]) ** 2 + (o[1] - X[f + 1]) ** 2 + (o[2] - X[f + 2]) ** 2 < 2.5e-7;
      }
      // A figure may have soft parts only: they rest when what carries them does.
      for (let i = 0; calm && i < this.soft.length; i++) {
        const s = this.soft[i], a = place[s.parent], b = bind[s.parent];
        turn(o, 0, world[s.parent], s.at[0] - b[0], s.at[1] - b[1], s.at[2] - b[2]);
        calm = (o[0] + a[0] - s.c[0]) ** 2 + (o[1] + a[1] - s.c[1]) ** 2 + (o[2] + a[2] - s.c[2]) ** 2 < 2.5e-7;
      }
      if (calm) return this.keep(false);
      this.quiet = this.lying = 0;
    }
    if (near) for (const s of this.solids) {
      if (!s.on) continue;
      const q = world[s.joint], a = place[s.joint], b = bind[s.joint];
      for (let k = 0; k < 3; k++) turn(s.m, k * 3, q, s.M[k * 3], s.M[k * 3 + 1], s.M[k * 3 + 2]);
      turn(s.c, 0, q, s.at[0] - b[0], s.at[1] - b[1], s.at[2] - b[2]);
      s.c[0] += a[0]; s.c[1] += a[1]; s.c[2] += a[2];
    }
    let moved = 0;
    // Skirts first: what lies on them is carried by them.
    for (const k of this.skirts) if (k.alive) moved = Math.max(moved, k.step(dt, air, ground, this.fresh, firm, this.lying > 10, this.limp));
    const grip = this.limp && this.lying > 10;
    for (const c of this.chains) {
      if (!c.alive || c.ring) continue;
      const { tune, first, n } = c, base = world[c.parent], r = tune.thick * this.size;
      // The root: held by the skin. A jump of the whole figure is no speed.
      const f = first * 3;
      this.carry(o, 0, rest, f, who, share, first * 4);
      const jx = o[0] - X[f], jy = o[1] - X[f + 1], jz = o[2] - X[f + 2], jump = this.fresh || jx * jx + jy * jy + jz * jz > 0.36 * this.size;
      if (jump && !this.fresh) for (let i = f; i < f + n * 3; i += 3) { X[i] += jx; X[i + 1] += jy; X[i + 2] += jz; T[i] += jx; T[i + 1] += jy; T[i + 2] += jz; }
      const bound = jump ? 0 : tune.bound ?? 0;
      if (bound > 0) this.along(c, base, o, bound);
      if (tune.bound) for (let k = 0; k < 4; k++) c.was[k] = base[k];
      if (tune.trail) { const k = jump ? 0 : Math.min(1, 7 * dt); for (let i = 0; i < 3; i++) c.way[i] = jump ? 0 : c.way[i] + ((i === 0 ? jx : i === 1 ? jy : jz) / dt - c.way[i]) * k; }
      const o0 = X[f] = o[0], o1 = X[f + 1] = o[1], o2 = X[f + 2] = o[2];
      moved = Math.max(moved, jx * jx + jy * jy + jz * jz);
      // Gravity shaped the part in the bind pose already: only its change counts.
      turn(o, 0, base, 0, 1, 0);
      // A head that lies or hangs: what was sculpted no longer holds, only the weight counts.
      const lies = this.limp ? 1 : tune.trail ? Math.min(1, Math.max(0, (0.75 - o[1]) * 1.6)) : 0, trail = tune.trail ?? 0, gust0 = air[0] - trail * c.way[0], gust1 = air[1] - trail * c.way[1], gust2 = air[2] - trail * c.way[2];
      // Hair behind the head, everything on the dead, and a cord on someone who lies: no piece whips round.
      const calm = !!tune.trail || this.limp || (!!tune.cling && o[1] < 0.5);
      const held = this.limp ? 0 : (1 - (tune.sag ?? 0)) * (1 - lies), gx = 9.81 * tune.heavy * o[0] * held, gy = 9.81 * tune.heavy * (o[1] * held - 1), gz = 9.81 * tune.heavy * o[2] * held;
      let px = base[0], py = base[1], pz = base[2], pw = base[3], hz = (this.limp ? tune.dead?.hz ?? tune.hz * 0.35 : tune.dead ? tune.hz + (tune.dead.hz - tune.hz) * lies : tune.hz) / Math.sqrt(this.size);
      const damping = tune.dead ? tune.damping + (tune.dead.damping - tune.damping) * lies : tune.damping;
      // Where the point before stood a tick ago: a fall alone turns no piece. What goes along with its carrier has that behind it already.
      const alone = bound === 0;
      let sx = alone ? o0 - jx : o0, sy = alone ? o1 - jy : o1, sz = alone ? o2 - jz : o2;
      for (let i = 1; i < n; i++, hz *= tune.slower) {
        const p = first + i, a = p * 3, whole = long[p], ax = X[a - 3], ay = X[a - 2], az = X[a - 1];
        // Way to this point if nothing bent here.
        const rx = arm[a], ry = arm[a + 1], rz = arm[a + 2], ux = 2 * (py * rz - pz * ry), uy = 2 * (pz * rx - px * rz), uz = 2 * (px * ry - py * rx), dx = rx + pw * ux + py * uz - pz * uy, dy = ry + pw * uy + pz * ux - px * uz, dz = rz + pw * uz + px * uy - py * ux;
        const tx = ax + dx, ty = ay + dy, tz = az + dz;
        let x: number, y: number, z: number, l = whole;
        const ox = X[a], oy = X[a + 1], oz = X[a + 2];
        if (this.fresh) { x = tx; y = ty; z = tz; }
        else {
          const w = 2 * Math.PI * hz, k = w * w, inner = 2 * damping * w, m = 1 / (1 + dt * (inner + tune.air) + dt * dt * k);
          x = ox + dt * (V[a] + dt * (k * (tx - ox) + (inner * (tx - T[a])) / dt + tune.air * gust0 + gx)) * m;
          y = oy + dt * (V[a + 1] + dt * (k * (ty - oy) + (inner * (ty - T[a + 1])) / dt + tune.air * gust1 + gy)) * m;
          z = oz + dt * (V[a + 2] + dt * (k * (tz - oz) + (inner * (tz - T[a + 2])) / dt + tune.air * gust2 + gz)) * m;
        }
        T[a] = tx; T[a + 1] = ty; T[a + 2] = tz;
        let bx = 0, by = 0, bz = 0, nx0 = 0, ny0 = 0, nz0 = 0;
        if (c.over) {
          this.carry(o, 0, rest, a, this.bed, this.bedShare, p * 4);
          bx = o[0]; by = o[1]; bz = o[2];
          if (this.liftShare[p] > 0) {
            const j = this.lift[p], m = this.move, u = this.liftShare[p];
            turn(o, 0, world[this.b.parents[j]], m[j * 3], m[j * 3 + 1], m[j * 3 + 2]);
            bx += o[0] * u; by += o[1] * u; bz += o[2] * u;
          }
          turn(o, 0, world[this.bed[p * 4]], this.out[a], this.out[a + 1], this.out[a + 2]);
          nx0 = o[0]; ny0 = o[1]; nz0 = o[2];
          const lies = tune.cling && !this.fresh ? Math.min(1, Math.max(0, (ny0 - 0.25) * 2.5)) : 0;
          if (lies > 0) {
            const s = Math.min(1, lies * tune.cling! * dt); x += (bx - x) * s; y += (by - y) * s; z += (bz - z) * s;
            // On a body that curls up it gathers instead of sliding on with its knot: this piece takes what the next one has too much.
            if (i < n - 1) {
              this.carry(o, 0, rest, a + 3, this.bed, this.bedShare, (p + 1) * 4);
              const spare = Math.max(0, long[p + 1] - Math.sqrt((o[0] - bx) ** 2 + (o[1] - by) ** 2 + (o[2] - bz) ** 2)), way = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2) - spare;
              l *= 1 - lies * (1 - Math.min(1, Math.max(0.4, way / l)));
            }
          }
          // On the dead it gathers bit by bit.
          if (tune.cling) { const was = this.short[p], to = l / whole, by = this.limp && !this.fresh ? 0.6 * dt : 1; l = whole * (this.short[p] = Math.max(was - by, Math.min(was + by, to))); }
          if (tune.cling && i < n - 1) { const j = c.joints[i] * 3, s = l / whole - 1; this.move[j] = rx * s; this.move[j + 1] = ry * s; this.move[j + 2] = rz * s; }
        }
        // Out of the bodies and off the ground, twice with the length in between.
        let rub = 1, floor = 0, wayX = 0, wayY = 0, wayZ = 0;
        if (c.away) { turn(o, 0, base, c.away[0], c.away[1], c.away[2]); wayX = o[0]; wayY = o[1]; wayZ = o[2]; }
        let turned = tune.bend + ((tune.slack ?? tune.bend) - tune.bend) * lies;
        if (tune.trail && lies > 0 && !jump) {
          // Lying folded under a head that rolls over it: it unfolds, it does not whip round.
          const vx = ox - ax, vy = oy - ay, vz = oz - az, fold = Math.acos(Math.max(-1, Math.min(1, (vx * dx + vy * dy + vz * dz) / (whole * Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-9))));
          turned = Math.max(turned, fold - 12 * dt);
        }
        for (let pass = 0; pass < 2; pass++) {
          let ex = x - ax, ey = y - ay, ez = z - az;
          const e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9;
          ex /= e; ey /= e; ez /= e;
          // Not further than hair or cloth would bend.
          const straight = (ex * dx + ey * dy + ez * dz) / whole, most = Math.cos(turned);
          if (straight < most) {
            const nx = ex - (straight * dx) / whole, ny = ey - (straight * dy) / whole, nz = ez - (straight * dz) / whole, side = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9, s = Math.sin(turned) / side;
            ex = (dx / whole) * most + nx * s; ey = (dy / whole) * most + ny * s; ez = (dz / whole) * most + nz * s;
          }
          if (c.away) {
            const inn = ((ex * wayX + ey * wayY + ez * wayZ) * whole - (dx * wayX + dy * wayY + dz * wayZ)) / whole;
            if (inn < 0) { ex -= wayX * inn; ey -= wayY * inn; ez -= wayZ * inn; const u = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez); ex *= u; ey *= u; ez *= u; }
          }
          x = ax + ex * l; y = ay + ey * l; z = az + ez * l;
          let between = false;
          if (near) {
            for (let h = 0; h < c.hits.length; h++) {
              const s = this.solids[c.hits[h]];
              if (!s.on) continue;
              const clear = this.clear[p * this.solids.length + c.hits[h]];
              const vx = x - s.c[0], vy = y - s.c[1], vz = z - s.c[2], reach = s.r + r;
              if (vx * vx + vy * vy + vz * vz > reach * reach) continue;
              const M = s.m, lx = vx * M[0] + vy * M[1] + vz * M[2], ly = vx * M[3] + vy * M[4] + vz * M[5], lz = vx * M[6] + vy * M[7] + vz * M[8], over = Math.max(0, Math.abs(ly) - s.half), A = 1 / ((s.wide + r) * (s.wide + r)), C = 1 / ((s.deep + r) * (s.deep + r)), B = Math.max(A, C), d = Math.sqrt(lx * lx * A + lz * lz * C + over * over * B);
              if (d >= clear || d < 1e-6) continue;
              // Touching takes speed away.
              rub = 0.8;
              // Along the steepest way out.
              const qx = lx * A, qy = (ly < 0 ? -over : over) * B, qz = lz * C, g = (clear - d) * d / (qx * qx + qy * qy + qz * qz || 1), ix = qx * g, iy = qy * g, iz = qz * g;
              const wx = ix * M[0] + iy * M[3] + iz * M[6], wy = ix * M[1] + iy * M[4] + iz * M[7], wz = ix * M[2] + iy * M[5] + iz * M[8];
              x += wx * firm; y += wy * firm; z += wz * firm;
              if (wx * nx0 + wy * ny0 + wz * nz0 < -0.7 * Math.sqrt(wx * wx + wy * wy + wz * wz)) between = true;
            }
          }
          if (c.over) { const d = (x - bx) * nx0 + (y - by) * ny0 + (z - bz) * nz0; if (d < 0) { const s = between ? d * squeezed : d; x -= s * nx0; y -= s * ny0; z -= s * nz0; } }
          floor = (ground.flat && !ground.boxes.length ? 0 : ground.top(x, z, y + 0.25)) + (tune.rests ? tune.rests * this.size : r * 0.5) + 0.004;
          if (y < floor) {
            // Cloth on the ground drags.
            rub = 0.55; y = floor; x += (ox - x) * 0.25; z += (oz - z) * 0.25;
          }
        }
        if (grip && rub < 1) {
          const sx = x - ox, sy = y - oy, sz = z - oz, s = Math.min(1, Math.sqrt(sx * sx + sy * sy + sz * sz) / 0.02);
          x = ox + sx * s; y = oy + sy * s; z = oz + sz * s;
        }
        let ex = x - ax, ey = y - ay, ez = z - az;
        const e = l / (Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9);
        ex *= e; ey *= e; ez *= e;
        if (calm && !jump && !this.fresh) {
          // Out of a body, off the ground or back from too sharp a bend: over some ticks, never at once.
          const vx = ox - sx, vy = oy - sy, vz = oz - sz, v = l / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-9), cos = Math.max(-1, Math.min(1, ((vx * ex + vy * ey + vz * ez) * v) / (l * l))), angle = Math.acos(cos), most = (this.limp && moved < 1.6e-5 ? 9 : 18) * (tune.cling ? (1 - this.rests) ** 2 + 0.06 : 1) * dt;
          if (angle > most) {
            const sin = Math.sin(angle) || 1e-9, o = (Math.sin(angle - most) / sin) * v, n = Math.sin(most) / sin;
            ex = vx * o + ex * n; ey = vy * o + ey * n; ez = vz * o + ez * n;
          }
        }
        if (ay + ey < floor) {
          // Its full length, but along the ground.
          const down = Math.max(-l, Math.min(l, floor - ay)), side = Math.sqrt(ex * ex + ez * ez) || 1e-9;
          let flat = Math.sqrt(l * l - down * down), fall = down;
          // Hair that stands on its end: a millimetre less room would push the end aside by centimetres. On the dead it gives way slowly.
          if (tune.trail && this.limp) { const most = side + (0.002 + 0.05 * (1 - this.rests)) * this.size; if (flat > most) { flat = most; fall = -Math.sqrt(l * l - flat * flat); } }
          const s = flat / side;
          ex *= s; ey = fall; ez *= s;
        }
        X[a] = ax + ex; X[a + 1] = ay + ey; X[a + 2] = az + ez;
        if (alone) { sx = ox; sy = oy; sz = oz; }
        else { sx = X[a]; sy = X[a + 1]; sz = X[a + 2]; }
        if (jump) V[a] = V[a + 1] = V[a + 2] = 0;
        else for (let k = 0; k < 3; k++) { const v = (X[a + k] - (k === 0 ? ox : k === 1 ? oy : oz)) / dt; V[a + k] = (v > 14 ? 14 : v < -14 ? -14 : v) * rub; }
        // The turn from the way it would go to the way it goes, on top of the one before.
        const ll = 1 / (l * whole), w = 1 + (dx * ex + dy * ey + dz * ez) * ll;
        let nx = (dy * ez - dz * ey) * ll, ny = (dz * ex - dx * ez) * ll, nz = (dx * ey - dy * ex) * ll, nw = w;
        if (w < 1e-5) { nx = 1; ny = 0; nz = 0; nw = 0; }
        const s = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
        nx *= s; ny *= s; nz *= s; nw *= s;
        const wx = nw * px + nx * pw + ny * pz - nz * py, wy = nw * py - nx * pz + ny * pw + nz * px, wz = nw * pz + nx * py - ny * px + nz * pw, ww = nw * pw - nx * px - ny * py - nz * pz;
        // Turn against the joint it hangs on.
        const j = c.joints[i - 1], t = j * 4;
        local[t] = pw * wx - px * ww - py * wz + pz * wy; local[t + 1] = pw * wy + px * wz - py * ww - pz * wx; local[t + 2] = pw * wz - px * wy + py * wx - pz * ww; local[t + 3] = pw * ww + px * wx + py * wy + pz * wz;
        px = wx; py = wy; pz = wz; pw = ww;
        F[p * 4] = wx; F[p * 4 + 1] = wy; F[p * 4 + 2] = wz; F[p * 4 + 3] = ww;
        const q = world[j], at = place[j];
        q[0] = wx; q[1] = wy; q[2] = wz; q[3] = ww;
        at[0] = ax; at[1] = ay; at[2] = az;
      }
    }
    for (let i = 0; i < this.soft.length; i++) {
      const s = this.soft[i], { x, v, t, tune } = s, q = world[s.parent], a = place[s.parent], b = bind[s.parent];
      turn(o, 0, q, s.at[0] - b[0], s.at[1] - b[1], s.at[2] - b[2]);
      const w = (2 * Math.PI * tune.hz) / Math.sqrt(this.size), k = w * w, inner = 2 * tune.damping * w, m = 1 / (1 + dt * inner + dt * dt * k), most = tune.most * this.size;
      let far = 0;
      s.c[0] = o[0] + a[0]; s.c[1] = o[1] + a[1]; s.c[2] = o[2] + a[2];
      let sx = 0, sy = 0, sz = 0;
      if (s.sag > 0) {
        // Fat does not keep its standing shape on someone who lies: what is on top flattens, what hangs in front sinks to the low side, what lies below is pressed out to the front.
        turn(o, 0, q, 0, 1, 0);
        const lies = Math.min(1, Math.max(0, (0.8 - o[1]) * 2));
        if (lies > 0) {
          turn(o, 0, q, s.side, 0, s.side ? 0 : 1);
          const top = o[1], sink = s.sag * lies * (s.side ? Math.min(1, Math.max(0, 0.25 + 1.5 * top)) : top > 0 ? 1 - 0.2 * top : 1 + top), out = s.side ? 0.5 * s.sag * lies * Math.max(0, -top) : 0;
          turn(o, 0, q, 0, 0, 1);
          sx = o[0] * out; sy = o[1] * out - sink; sz = o[2] * out;
        }
      }
      const wx = s.c[0] + sx, wy = s.c[1] + sy, wz = s.c[2] + sz, jump = this.fresh || (wx - t[0]) ** 2 + (wy - t[1]) ** 2 + (wz - t[2]) ** 2 > 0.36 * this.size;
      turn(o, 0, q, 0, 1, 0);
      for (let c = 0; c < 3; c++) {
        const to = c === 0 ? wx : c === 1 ? wy : wz;
        if (jump) { x[c] = to; v[c] = 0; }
        else {
          const g = 9.81 * tune.heavy * (c === 1 ? o[1] - 1 : o[c]);
          v[c] = (v[c] + dt * (k * (to - x[c]) + (inner * (to - t[c])) / dt + g)) * m;
          x[c] += dt * v[c];
        }
        t[c] = to;
        far += (x[c] - to) ** 2;
      }
      far = Math.sqrt(far);
      // Flesh stretches softly to its end, never beyond.
      const s1 = far > 1e-9 ? (most * Math.tanh(far / most)) / far : 1, dx = (x[0] - t[0]) * s1, dy = (x[1] - t[1]) * s1, dz = (x[2] - t[2]) * s1, j = s.joint * 3;
      if (far > most * 2) for (let c = 0; c < 3; c++) x[c] = t[c] + ((x[c] - t[c]) * most * 2) / far;
      back(o, q, dx + sx, dy + sy, dz + sz);
      for (let c = 0; c < 3; c++) this.move[j + c] = o[c] + this.push[i * 3 + c];
    }
    this.lying = moved < 1e-7 ? this.lying + 1 : 0;
    this.rests = this.limp ? Math.max(0, Math.min(1, this.rests + (dt / 1.1) * (1 - moved / 4e-4))) : 0;
    let fast = 0;
    for (let i = 0; i < V.length; i++) { const v = V[i] * V[i]; if (v > fast) fast = v; }
    for (const s of this.soft) for (let c = 0; c < 3; c++) { const v = s.v[c] * s.v[c]; if (v > fast) fast = v; }
    this.quiet = fast < 9e-4 ? this.quiet + 1 : 0;
    this.fresh = false;
    if (this.quiet > 40 || (this.limp && this.lying > 120)) this.keep(true);
  }
  /** Notes how the joints lie, or lays them so again. */
  private keep(note: boolean) {
    const { own, kept } = this, { local, world, place } = this.b;
    for (let i = 0, k = 0; i < own.length; i++) {
      const j = own[i], q = world[j], p = place[j], t = j * 4;
      if (note) for (let a = 0; a < 4; a++) { kept[k + a] = local[t + a]; kept[k + 4 + a] = q[a]; }
      else for (let a = 0; a < 4; a++) { local[t + a] = kept[k + a]; q[a] = kept[k + 4 + a]; }
      for (let a = 0; a < 3; a++) if (note) kept[k + 8 + a] = p[a]; else p[a] = kept[k + 8 + a];
      k += 11;
    }
  }
}
function turn(o: Float64Array, at: number, q: ArrayLike<number>, x: number, y: number, z: number) {
  const qx = q[0], qy = q[1], qz = q[2], w = q[3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[at] = x + w * tx + qy * tz - qz * ty; o[at + 1] = y + w * ty + qz * tx - qx * tz; o[at + 2] = z + w * tz + qx * ty - qy * tx;
}
function back(o: Float64Array, q: ArrayLike<number>, x: number, y: number, z: number) {
  const qx = -q[0], qy = -q[1], qz = -q[2], w = q[3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[0] = x + w * tx + qy * tz - qz * ty; o[1] = y + w * ty + qz * tx - qx * tz; o[2] = z + w * tz + qx * ty - qy * tx;
}
