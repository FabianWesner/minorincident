// Cloth that goes all round: skirts, robes, coats, long shirts, open vests. A net of columns and levels; the top row is held by
// the skin. Weight and air move it, neighbours hold it together, and the legs push it out: not only at the knots of the net but
// all over its surface, and always to the cloth's own outer side, so that a leg that is too fast for one tick is still caught.
import type { World } from '../core/world';
import type { Bones } from './secondary';
import type { Swing } from './tune';

export type Post = { on: boolean; m: Float64Array; c: Float64Array; half: number; wide: number; deep: number; heel?: boolean; /** What is left of a limb: a hem can curl over its end. */ stump?: boolean };
/** The same on its way between two ticks. */
type Going = Post & { here: Float64Array; m0: Float64Array; c0: Float64Array; /** Its axes now: as they are, and in its own measure, in which it is round with radius 1 and `tall` half long. */ now: Float64Array; own: Float64Array; tall: number };
export type Net = {
  tune: Swing; parent: number; /** First number of each column in the arrays below; columns side by side, closed. */ first: number[]; levels: number; joints: Int32Array[];
  X: Float64Array; V: Float64Array; T: Float64Array; rest: Float64Array; long: Float64Array;
  /** Puts where the skin has a point into the first three numbers of `o`. */
  carry(o: Float64Array, i: number): void;
};
const flat = (n: number) => new Float64Array(n);
/** Places on a cell where the cloth is held against the legs, as shares of its four corners. */
const spots = Float64Array.from([0.33, 0.67, 1].flatMap(u => [0, 0.33, 0.67].flatMap(f => [(1 - f) * (1 - u), f * (1 - u), (1 - f) * u, f * u, 0])));
const sweeps = 2, halves = 2, rise = 0.3, tuck = 0.5, lean = 0.35, out = 0.6;
/** How far a strip may bend back against the one above it, as a cosine. */
const fold = 0.3;
/** How far a piece turns about its own length in a tick at most: 24 degrees. */
const cosMost = Math.cos(0.42), sinMost = Math.sin(0.42);
/** Metres a leg may have come through the cloth in one tick and still be put back behind it. */
const slip = 0.04, slipLying = 0.04;

export class Skirt {
  alive = true;
  readonly n: number; private readonly L: number;
  private readonly wide: Float64Array;
  /** Turn of each segment in the bind pose, taken back. */
  private readonly back: Float64Array;
  private readonly o = flat(6); private readonly q = flat(4); private readonly r: number;
  private readonly longHem: boolean;
  private readonly shod: boolean;
  private readonly near: Uint8Array;
  private readonly spin: 1 | -1;
  /** Way out of each column in the bind pose, and now: a cell that has folded over does not know any more where out is. */
  private readonly face: Float64Array; private readonly faces: Float64Array;
  constructor(readonly net: Net, private readonly b: Bones, posts: Post[], private readonly size: number) {
    const { first, levels: L, rest } = net, n = (this.n = first.length);
    this.shod = posts.some(p => p.heel);
    this.longHem = posts.some(p => p.heel && rest[(first[0] + L - 1) * 3 + 1] < p.deep * 4);
    this.root = flat(n * 3); this.posts = posts.map(p => Object.assign(p, { now: flat(9), own: flat(9), here: flat(3), m0: flat(9), c0: flat(3), tall: 0 }));
    this.side = flat(n * L * 3);
    this.L = L; this.r = net.tune.thick * size;
    this.wide = flat(n * L); this.back = flat(n * L * 4); this.near = new Uint8Array(n * L * posts.length);
    // Which way round the columns go decides which side is out.
    let turn = 0; for (let c = 0; c < n; c++) { const a = first[c] * 3, z = first[(c + 1) % n] * 3; turn += rest[a] * rest[z + 2] - rest[a + 2] * rest[z]; }
    this.spin = turn > 0 ? 1 : -1;
    this.face = flat(n * 3); this.faces = flat(n * 3);
    for (let c = 0; c < n; c++) { const a = first[c] * 3, z = first[(c + 1) % n] * 3, x = rest[z] - rest[a], y = rest[z + 2] - rest[a + 2], l = Math.hypot(x, y) || 1; this.face[c * 3] = (this.spin * y) / l; this.face[c * 3 + 2] = (-this.spin * x) / l; }
    for (let c = 0; c < n; c++) for (let l = 0; l < L; l++) {
      const a = (first[c] + l) * 3, z = (first[(c + 1) % n] + l) * 3;
      this.wide[c * L + l] = Math.hypot(rest[a] - rest[z], rest[a + 1] - rest[z + 1], rest[a + 2] - rest[z + 2]);
      if (l) { this.frame(this.q, rest, c, l); for (let k = 0; k < 4; k++) this.back[(c * L + l) * 4 + k] = k < 3 ? -this.q[k] : this.q[k]; }
    }
  }
  /** Turn of the segment that ends in point `l` of column `c`: down the cloth, along it, and out. */
  private frame(o: Float64Array, X: Float64Array, c: number, l: number, side?: Float64Array) {
    const { first } = this.net, n = this.n, b = (first[c] + l) * 3, a = b - 3, e = (first[(c + 1) % n] + l) * 3, w = (first[(c + n - 1) % n] + l) * 3;
    let dx = X[a] - X[b], dy = X[a + 1] - X[b + 1], dz = X[a + 2] - X[b + 2], s = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    dx *= s; dy *= s; dz *= s;
    // Along the cloth, from both neighbours, at both ends of the segment.
    let ex = X[e] - X[w] + X[e - 3] - X[w - 3], ey = X[e + 1] - X[w + 1] + X[e - 2] - X[w - 2], ez = X[e + 2] - X[w + 2] + X[e - 1] - X[w - 1];
    const p = ex * dx + ey * dy + ez * dz;
    ex -= p * dx; ey -= p * dy; ez -= p * dz; s = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (s < 1e-6) { ex = dy; ey = -dx; ez = 0; s = Math.sqrt(ex * ex + ey * ey) || 1; }
    ex /= s; ey /= s; ez /= s;
    if (side) {
      // Where it lies in folds the neighbours change sides, and along the cloth would point the other way at once: it turns round over some ticks.
      const k = (c * this.L + l) * 3; let ox = side[k], oy = side[k + 1], oz = side[k + 2];
      if (ex * ox + ey * oy + ez * oz < 0.9 && ox * ox + oy * oy + oz * oz > 0.5) {
        const f = ox * dx + oy * dy + oz * dz; ox -= f * dx; oy -= f * dy; oz -= f * dz; s = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (s > 0.1) {
          ox /= s; oy /= s; oz /= s;
          const cos = ex * ox + ey * oy + ez * oz;
          if (cos < cosMost) {
            // Square to the old one, round the piece itself, to the side the new one is on.
            const hx = dy * oz - dz * oy, hy = dz * ox - dx * oz, hz = dx * oy - dy * ox; const way = ex * hx + ey * hy + ez * hz < 0 ? -sinMost : sinMost;
            ex = ox * cosMost + hx * way; ey = oy * cosMost + hy * way; ez = oz * cosMost + hz * way;
          }
        }
      }
      side[k] = ex; side[k + 1] = ey; side[k + 2] = ez;
    }
    const nx = ey * dz - ez * dy, ny = ez * dx - ex * dz, nz = ex * dy - ey * dx, t = ex + dy + nz;
    // Columns of the turn: along, up, out.
    if (t > 0) { const k = Math.sqrt(t + 1) * 2; o[3] = k / 4; o[0] = (dz - ny) / k; o[1] = (nx - ez) / k; o[2] = (ey - dx) / k; }
    else if (ex > dy && ex > nz) { const k = Math.sqrt(1 + ex - dy - nz) * 2; o[3] = (dz - ny) / k; o[0] = k / 4; o[1] = (dx + ey) / k; o[2] = (nx + ez) / k; }
    else if (dy > nz) { const k = Math.sqrt(1 + dy - ex - nz) * 2; o[3] = (nx - ez) / k; o[0] = (dx + ey) / k; o[1] = k / 4; o[2] = (ny + dz) / k; }
    else { const k = Math.sqrt(1 + nz - ex - dy) * 2; o[3] = (ey - dx) / k; o[0] = (nx + ez) / k; o[1] = (ny + dz) / k; o[2] = k / 4; }
  }
  /** Along the cloth, as drawn last, for each segment. */
  private readonly side: Float64Array;
  /** `firm`: how much legs and ground count, 0 to 1; without them it follows the skin, which is enough far away. */
  step(dt: number, air: ArrayLike<number>, ground: World, fresh: boolean, firm: number, still: boolean, limp = false) {
    const { net, n, L, o, posts, wide, r, near } = this, { X, V, T, rest, long, first, tune, parent } = net, { world, place, bind } = this.b, P = posts.length, q = world[parent], a = place[parent], b = bind[parent], held = 1 - (tune.sag ?? 0), bodies = firm > 0;
    this.firm = firm;
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3], ux = 2 * (qx * qy - qw * qz), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qw * qx), gx = 9.81 * tune.heavy * ux * held, gy = 9.81 * tune.heavy * (uy * held - 1), gz = 9.81 * tune.heavy * uz * held;
    // Round someone who stands it keeps its sewn shape; round someone who lies it is only cloth.
    const lie = Math.min(1, Math.max(0, (0.6 - uy) * 2)), own = 0.35 * (1 - lie), follow = own + (1 - own) * (1 - firm), base = (2 * Math.PI * tune.hz * (1 - 0.55 * lie)) / Math.sqrt(this.size);
    for (let c = 0; c < n; c++) { const x = this.face[c * 3], z = this.face[c * 3 + 2], hx = 2 * qy * z, hy = 2 * (qz * x - qx * z), hh = -2 * qy * x; this.faces[c * 3] = x + qw * hx + qy * hh - qz * hy; this.faces[c * 3 + 1] = qw * hy + qz * hx - qx * hh; this.faces[c * 3 + 2] = z + qw * hh + qx * hy - qy * hx; }
    this.lying = lie >= 0.5;
    // A heel can catch the hanging cloth but must not flip it over the belt.
    // On the back keep a bend limit too, so the hem cannot double back through a knee.
    const hanging = this.shod && !limp && posts.every(p => p.on && !p.stump);
    const upright = hanging && lie === 0, onBack = hanging && lie > 0 && qy * qz > qw * qx;
    const bend = fold - (onBack ? 0.35 : 1.3) * lie;
    if (fresh) this.side.fill(0);
    let jump = fresh, moved = 0;
    for (let c = 0; c < n; c++) {
      const f = first[c] * 3;
      net.carry(o, first[c]);
      const jx = o[0] - X[f], jy = o[1] - X[f + 1], jz = o[2] - X[f + 2];
      if (jx * jx + jy * jy + jz * jz > 0.36 * this.size) jump = true;
      moved = Math.max(moved, jx * jx + jy * jy + jz * jz);
      for (let x = 0; x < 3; x++) { this.root[c * 3 + x] = X[f + x]; X[f + x] = T[f + x] = o[x]; }
    }
    for (let c = 0; c < n; c++) {
      let hz = base;
      for (let l = 1; l < L; l++, hz *= tune.slower) {
        const i = first[c] + l, k = i * 3, vx = rest[k] - b[0], vy = rest[k + 1] - b[1], vz = rest[k + 2] - b[2], hx = 2 * (qy * vz - qz * vy), hy = 2 * (qz * vx - qx * vz), hh = 2 * (qx * vy - qy * vx);
        let tx = a[0] + vx + qw * hx + qy * hh - qz * hy, ty = a[1] + vy + qw * hy + qz * hx - qx * hh, tz = a[2] + vz + qw * hh + qx * hy - qy * hx;
        if (follow > 0) { net.carry(o, i); tx += (o[0] - tx) * follow; ty += (o[1] - ty) * follow; tz += (o[2] - tz) * follow; }
        if (jump) { X[k] = tx; X[k + 1] = ty; X[k + 2] = tz; V[k] = V[k + 1] = V[k + 2] = 0; }
        else {
          const kk = hz * hz, inner = 2 * tune.damping * hz, m = 1 / (1 + dt * (inner + tune.air) + dt * dt * kk);
          V[k] = (V[k] + dt * (kk * (tx - X[k]) + (inner * (tx - T[k])) / dt + tune.air * air[0] + gx)) * m;
          V[k + 1] = (V[k + 1] + dt * (kk * (ty - X[k + 1]) + (inner * (ty - T[k + 1])) / dt + tune.air * air[1] + gy)) * m;
          V[k + 2] = (V[k + 2] + dt * (kk * (tz - X[k + 2]) + (inner * (tz - T[k + 2])) / dt + tune.air * air[2] + gz)) * m;
        }
        T[k] = tx; T[k + 1] = ty; T[k + 2] = tz;
      }
    }
    // A running leg goes further in one tick than it is thick: legs, belt and cloth move in halves.
    const was = this.was, touch = this.touch, parts = bodies && !jump && this.quick(first[0] * 3) ? halves : 1, root = this.root;
    // Slow feet pass below the hem. A shoe lying under a prone body would lift the whole skirt.
    const shoes = (upright && parts > 1) || (onBack && this.longHem);
    const slope = shoes && upright ? -0.62 : 0.75;
    touch.fill(0);
    for (let c = 0; c < n; c++) for (let l = 1; l < L; l++) { const k = (first[c] + l) * 3, w = (c * L + l) * 3; for (let x = 0; x < 3; x++) was[w + x] = X[k + x]; }
    for (let part = 1; part <= parts; part++) {
      const t = part / parts;
      if (bodies) this.between(jump || this.stale ? 1 : t, part === parts);
      for (let c = 0; c < n; c++) {
        const f = first[c] * 3; for (let x = 0; x < 3; x++) X[f + x] = root[c * 3 + x] + (T[f + x] - root[c * 3 + x]) * t;
        for (let l = 1; l < L; l++) { const k = f + l * 3; for (let x = 0; x < 3; x++) X[k + x] += (V[k + x] * dt) / parts; }
      }
      if (bodies && P) this.cull(shoes);
      for (let s = 0; s < sweeps; s++) for (let l = 1; l < L; l++) {
        for (let c = 0; c < n; c++) {
          const d = c + 1 === n ? 0 : c + 1, i = (first[c] + l) * 3, j = (first[d] + l) * 3, x = X[j] - X[i], y = X[j + 1] - X[i + 1], z = X[j + 2] - X[i + 2], e = Math.sqrt(x * x + y * y + z * z), w = wide[c * L + l], most = w * 1.12, least = w * 0.35;
          if (e <= most && e >= least) continue;
          const g = ((e - (e > most ? most : least)) / (e || 1)) * 0.5;
          X[i] += x * g; X[i + 1] += y * g; X[i + 2] += z * g; X[j] -= x * g; X[j + 1] -= y * g; X[j + 2] -= z * g;
        }
        if (bodies) for (let c = 0; c < n; c++) {
          // The way out is asked for once, and again after the cell was moved.
          let known = false;
          for (let h = 0; h < P; h++) {
            if (!near[(c * L + l) * P + h]) continue;
            if (!known && !this.facing(c, l)) { if (posts[h].stump) { this.away(c, l, posts[h]); this.press(c, l, posts[h], s < sweeps - 1); } continue; }
            known = !this.press(c, l, posts[h], s < sweeps - 1);
          }
        }
        for (let c = 0; c < n; c++) {
          const i = first[c] + l, k = i * 3, w = c * L + l;
          for (let pass = 0; pass < 2; pass++) {
            let x = X[k] - X[k - 3], y = X[k + 1] - X[k - 2], z = X[k + 2] - X[k - 1];
            let e = Math.sqrt(x * x + y * y + z * z) || 1e-9;
            // Sewn on at the belt: it can lie on a raised thigh, but not fold over upwards or into the body.
            const up = (x * ux + y * uy + z * uz) / e - (l === 1 ? rise : slope), fx = this.faces[c * 3], fy = this.faces[c * 3 + 1], fz = this.faces[c * 3 + 2];
            if (up > 0) { x -= ux * up * e; y -= uy * up * e; z -= uz * up * e; }
            // A strip bends, but it does not fold flat back onto the one above it: the lining would show.
            if (l > 1 && (onBack || lie < 1)) { const h = 1 / long[i - 1], px = (X[k - 3] - X[k - 6]) * h, py = (X[k - 2] - X[k - 5]) * h, pz = (X[k - 1] - X[k - 4]) * h, shut = (x * px + y * py + z * pz) / e - bend; if (shut < 0) { x -= px * shut * e; y -= py * shut * e; z -= pz * shut * e; e = Math.sqrt(x * x + y * y + z * z) || 1e-9; } }
            const back = (x * fx + y * fy + z * fz) / e + tuck;
            if (l === 1 && back < 0) { x -= fx * back * e; y -= fy * back * e; z -= fz * back * e; }
            // Round the body each strip keeps its place: along the cloth it gives only so far.
            const sx = fy * uz - fz * uy, sy = fz * ux - fx * uz, sz = fx * uy - fy * ux, side = (x * sx + y * sy + z * sz) / e, most = l === 1 ? lean : lean * 1.4, over = side > most ? side - most : side < -most ? side + most : 0;
            if (over) { x -= sx * over * e; y -= sy * over * e; z -= sz * over * e; }
            if (up > 0 || back < 0 || over) e = Math.sqrt(x * x + y * y + z * z) || 1e-9;
            const g = long[i] / e;
            X[k] = X[k - 3] + x * g; X[k + 1] = X[k - 2] + y * g; X[k + 2] = X[k - 1] + z * g;
            if (!bodies) break;
            const floor = (ground.flat && !ground.boxes.length ? 0 : ground.top(X[k], X[k + 2], X[k + 1] + 0.25)) + r * 0.5 + 0.004;
            if (X[k + 1] >= floor) break;
            // Its full length, along the ground.
            touch[w] = 2;
            x = X[k] - X[k - 3]; z = X[k + 2] - X[k - 1]; y = Math.max(-long[i], Math.min(long[i], floor - X[k - 2]));
            const wide_ = Math.sqrt(x * x + z * z) || 1e-9, t = Math.sqrt(long[i] * long[i] - y * y) / wide_;
            X[k] = X[k - 3] + x * t; X[k + 1] = X[k - 2] + y; X[k + 2] = X[k - 1] + z * t;
            break;
          }
        }
      }
    }
    this.stale = !bodies;
    // A leg that jumps can turn it inside out over the belt like an umbrella. In a slam a vest flies up for a moment and falls again; what stays up never would: back to its sewn shape.
    let over = 0;
    for (let c = 0; c < n; c++) { const f = first[c] * 3; if ((X[f + 3] - X[f]) * ux + (X[f + 4] - X[f + 1]) * uy + (X[f + 5] - X[f + 2]) * uz > 0) over++; }
    this.over = over * 2 > n ? this.over + 1 : 0;
    // On the dead it sinks back, it does not jump.
    if (this.over > 6 && limp) for (let c = 0; c < n; c++) for (let k = first[c] * 3 + 3; k < (first[c] + L) * 3; k++) X[k] += (T[k] - X[k]) * 0.05;
    else if (this.over > 6) { this.over = 0; jump = true; for (let c = 0; c < n; c++) for (let k = first[c] * 3 + 3; k < (first[c] + L) * 3; k++) { X[k] = T[k]; V[k] = 0; } }
    for (let c = 0; c < n; c++) for (let l = 1; l < L; l++) {
      const i = first[c] + l, k = i * 3, w = c * L + l, rub = (touch[w] === 2 ? 0.5 : touch[w] ? 0.85 : 1) * (1 - 0.8 * lie);
      if (jump) continue;
      if (still || lie > 0.6) {
        // On someone who lies, cloth creeps; what rests stays.
        const x = X[k] - was[w * 3], y = X[k + 1] - was[w * 3 + 1], z = X[k + 2] - was[w * 3 + 2], d = Math.sqrt(x * x + y * y + z * z), most = still ? 0.006 : 0.05, g = still && touch[w] && d < 0.0012 ? 0 : d > most ? most / d : 1;
        X[k] = was[w * 3] + x * g; X[k + 1] = was[w * 3 + 1] + y * g; X[k + 2] = was[w * 3 + 2] + z * g;
      }
      for (let x = 0; x < 3; x++) { const v = (X[k + x] - was[w * 3 + x]) / dt; V[k + x] = (v > 9 ? 9 : v < -9 ? -9 : v) * rub; }
    }
    // On the dead cloth comes to rest: from when the body lies each knot may go less and less far beyond what the belt goes, and what is caught between legs and ground stops working its way out.
    this.rests = !limp || jump || uy > 0.75 ? 0 : Math.max(0, Math.min(1, this.rests + (dt / 1.1) * (1 - moved / 4e-4)));
    if (this.rests > 0) {
      const most = 0.03 * (1 - this.rests) ** 2 + 0.0006 + Math.sqrt(moved);
      for (let c = 0; c < n; c++) for (let l = 1; l < L; l++) {
        const k = (first[c] + l) * 3, w = (c * L + l) * 3, x = X[k] - was[w], y = X[k + 1] - was[w + 1], z = X[k + 2] - was[w + 2], d = Math.sqrt(x * x + y * y + z * z);
        if (d <= most) continue;
        const g = most / d, v = (1 - this.rests) / dt;
        X[k] = was[w] + x * g; X[k + 1] = was[w + 1] + y * g; X[k + 2] = was[w + 2] + z * g;
        V[k] = x * g * v; V[k + 1] = y * g * v; V[k + 2] = z * g * v;
      }
    }
    this.write();
    return moved;
  }
  /** How far the cloth on someone dead has come to rest, 0 to 1. */
  private rests = 0;
  private readonly root: Float64Array;
  private readonly posts: Going[];
  /** Whether a leg moves so fast against the belt that one step for a whole tick would be too coarse. */
  private quick(f: number) {
    const { T } = this.net, root = this.root, x = T[f] - root[0], y = T[f + 1] - root[1], z = T[f + 2] - root[2];
    for (const s of this.posts) {
      if (!s.on || s.heel) continue;
      const dx = s.c[0] - s.c0[0] - x, dy = s.c[1] - s.c0[1] - y, dz = s.c[2] - s.c0[2] - z, a = (s.m[3] - s.m0[3]) * s.half, b = (s.m[4] - s.m0[4]) * s.half, c = (s.m[5] - s.m0[5]) * s.half;
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) + Math.sqrt(a * a + b * b + c * c) > 0.025) return true;
    }
    return false;
  }
  /** Puts the posts where they are at a part of this tick. */
  private between(t: number, last: boolean) {
    for (const s of this.posts) {
      const A = 1 / (s.wide + this.r), C = 1 / (s.deep + this.r), Y = 2 / (s.wide + s.deep + 2 * this.r);
      for (let k = 0; k < 9; k++) s.own[k] = (s.now[k] = s.m0[k] + (s.m[k] - s.m0[k]) * t) * (k < 3 ? A : k < 6 ? Y : C);
      s.tall = s.half * Y;
      for (let k = 0; k < 3; k++) s.here[k] = s.c0[k] + (s.c[k] - s.c0[k]) * t;
      if (last) { s.m0.set(s.m); s.c0.set(s.c); }
    }
  }
  private lying = false;
  private firm = 1;
  /** Ticks in a row in which most of the first row points up. */
  private over = 0;
  /** The posts of the last tick are not known: it was far away. */
  private stale = true;
  private readonly was = flat(256 * 3); private readonly touch = new Uint8Array(256);
  /** Which posts can meet which cell in this tick. */
  private cull(shoes: boolean) {
    const { net, n, L, posts, near, r } = this, { X, first, long } = net, P = posts.length;
    for (let c = 0; c < n; c++) {
      const d = c + 1 === n ? 0 : c + 1;
      for (let l = 1; l < L; l++) {
        const i = (first[c] + l) * 3, j = (first[d] + l) * 3, x = (X[i] + X[i - 3] + X[j] + X[j - 3]) / 4, y = (X[i + 1] + X[i - 2] + X[j + 1] + X[j - 2]) / 4, z = (X[i + 2] + X[i - 1] + X[j + 2] + X[j - 1]) / 4, own = 0.5 * long[first[c] + l] + 0.5 * this.wide[c * L + l];
        for (let h = 0; h < P; h++) {
          const s = posts[h], M = s.now, dx = x - s.here[0], dy = y - s.here[1], dz = z - s.here[2], along = dx * M[3] + dy * M[4] + dz * M[5], t = along > s.half ? s.half : along < -s.half ? -s.half : along, far = (s.wide > s.deep ? s.wide : s.deep) + r + own + slip;
          near[(c * L + l) * P + h] = s.on && (!s.heel || shoes) && dx * dx + dy * dy + dz * dz - 2 * t * along + t * t < far * far ? 1 : 0;
        }
      }
    }
  }
  /** Which way is out for a cell: across the cloth as it lies now. False when it does not know. */
  private facing(c: number, l: number) {
    const { net, n, spin, faces, lying, way } = this, X = net.X, d = c + 1 === n ? 0 : c + 1, i = (net.first[c] + l) * 3, j = (net.first[d] + l) * 3;
    const ax = X[j] - X[i] + X[j - 3] - X[i - 3], ay = X[j + 1] - X[i + 1] + X[j - 2] - X[i - 2], az = X[j + 2] - X[i + 2] + X[j - 1] - X[i - 1], bx = X[i - 3] - X[i] + X[j - 3] - X[j], by = X[i - 2] - X[i + 1] + X[j - 2] - X[j + 1], bz = X[i - 1] - X[i + 2] + X[j - 1] - X[j + 2], fx = faces[c * 3], fy = faces[c * 3 + 1], fz = faces[c * 3 + 2];
    let nx = (ay * bz - az * by) * -spin, ny = (az * bx - ax * bz) * -spin, nz = (ax * by - ay * bx) * -spin, q = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (q < 1e-9) return false;
    nx /= q; ny /= q; nz /= q;
    // Folded over it does not know any more where out is; when lying, press() only acts inside a post, so the bind outward direction lifts it out.
    if (nx * fx + ny * fy + nz * fz < -0.25) {
      if (!lying) return false;
      way[0] = fx; way[1] = fy; way[2] = fz; way[3] = way[4] = way[5] = 0; return true;
    }
    // And always a little away from the body's middle, so that a raised thigh lifts the cloth instead of pushing it aside.
    nx += fx * out; ny += fy * out; nz += fz * out; q = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= q; ny *= q; nz *= q;
    way[0] = nx; way[1] = ny; way[2] = nz; way[3] = bx; way[4] = by; way[5] = bz;
    return true;
  }
  /** For a hem that has curled over the end of a stump: straight away from the stump's middle line. */
  private away(c: number, l: number, s: Going) {
    const { net, n, way } = this, X = net.X, i = (net.first[c] + l) * 3, j = (net.first[c + 1 === n ? 0 : c + 1] + l) * 3, M = s.now, h = s.here;
    const dx = (X[i] + X[i - 3] + X[j] + X[j - 3]) / 4 - h[0], dy = (X[i + 1] + X[i - 2] + X[j + 1] + X[j - 2]) / 4 - h[1], dz = (X[i + 2] + X[i - 1] + X[j + 2] + X[j - 1]) / 4 - h[2];
    const along = dx * M[3] + dy * M[4] + dz * M[5], t = Math.max(-s.half, Math.min(s.half, along)), x = dx - t * M[3], y = dy - t * M[4], z = dz - t * M[5], q = Math.sqrt(x * x + y * y + z * z);
    if (q > 1e-6) { way[0] = x / q; way[1] = y / q; way[2] = z / q; } else { way[0] = M[6]; way[1] = M[7]; way[2] = M[8]; }
    way[3] = way[4] = way[5] = 0;
  }
  private readonly way = flat(6);
  /** Lifts the cloth of one cell off one post, along its way out. True when it moved. */
  private press(c: number, l: number, s: Going, both: boolean) {
    const { net, n, L, touch, lying, way: out } = this, X = net.X, d = c + 1 === n ? 0 : c + 1, i = (net.first[c] + l) * 3, j = (net.first[d] + l) * 3, M = s.now, m = s.own, H = s.tall, sx = s.here[0], sy = s.here[1], sz = s.here[2], nx = out[0], ny = out[1], nz = out[2];
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8], wx = nx * m0 + ny * m1 + nz * m2, wy = nx * m3 + ny * m4 + nz * m5, wz = nx * m6 + ny * m7 + nz * m8;
    // Test against the plane tangent to the post facing the cell's centre, from the nearest point on its axis.
    const dx = (X[i - 3] + X[j - 3] + X[i] + X[j]) * 0.25 - sx, dy = (X[i - 2] + X[j - 2] + X[i + 1] + X[j + 1]) * 0.25 - sy, dz = (X[i - 1] + X[j - 1] + X[i + 2] + X[j + 2]) * 0.25 - sz;
    const along = dx * m3 + dy * m4 + dz * m5;
    let rx = dx * m0 + dy * m1 + dz * m2, ry = along - Math.max(-H, Math.min(H, along)), rz = dx * m6 + dy * m7 + dz * m8;
    // Lying, only inside spots count. Standing, a spot beyond the plane is clear only if its ray goes no nearer.
    // If it goes towards the plane, use the way out itself as the plane normal.
    if (!lying && rx * wx + ry * wy + rz * wz < 0) { rx = wx; ry = wy; rz = wz; }
    const gx = rx * m0 + ry * m3 + rz * m6, gy = rx * m1 + ry * m4 + rz * m7, gz = rx * m2 + ry * m5 + rz * m8, past = gx * sx + gy * sy + gz * sz + Math.sqrt(rx * rx + ry * ry + rz * rz) + H * Math.abs(ry) + 1e-6;
    let pa = gx * X[i - 3] + gy * X[i - 2] + gz * X[i - 1] - past, pb = gx * X[j - 3] + gy * X[j - 2] + gz * X[j - 1] - past, pe = gx * X[i] + gy * X[i + 1] + gz * X[i + 2] - past, pg = gx * X[j] + gy * X[j + 1] + gz * X[j + 2] - past;
    if (pa > 0 && pb > 0 && pe > 0 && pg > 0) return false;
    const most = 2.2 * Math.max(s.wide, s.deep), gap = lying ? slipLying : slip, top = both && l > 1, bx = out[3], by = out[4], bz = out[5];
    let q = 0, met = false;
    for (let k = 0; k < spots.length; k += 5) {
      const a = spots[k], b = spots[k + 1], e = spots[k + 2], g = spots[k + 3];
      if (pa * a + pb * b + pe * e + pg * g > 0) continue;
      const x = X[i - 3] * a + X[j - 3] * b + X[i] * e + X[j] * g - sx, y = X[i - 2] * a + X[j - 2] * b + X[i + 1] * e + X[j + 1] * g - sy, z = X[i - 1] * a + X[j - 1] * b + X[i + 2] * e + X[j + 2] * g - sz;
      // In the post's own measure it is round, radius 1, with round ends.
      const px = x * m0 + y * m1 + z * m2, pz = x * m6 + y * m7 + z * m8; let py = x * m3 + y * m4 + z * m5;
      // Along the line out: where does it leave the post? Not at all when it misses it, or the post lies behind or further away than `gap`.
      let vx = wx, vy = wy, vz = wz, ox = nx, oy = ny, oz = nz;
      const cc = px * px + pz * pz - 1;
      if (lying) {
        const beyond = py > H ? py - H : py < -H ? py + H : 0;
        if (cc + beyond * beyond >= 0) continue;
        // Inside, on someone who lies: across the leg, not along it, and rather towards where the cloth hangs from.
        const h = 0.35 / (Math.sqrt(bx * bx + by * by + bz * bz) || 1); ox += bx * h; oy += by * h; oz += bz * h;
        const along = 0.85 * (ox * M[3] + oy * M[4] + oz * M[5]); ox -= along * M[3]; oy -= along * M[4]; oz -= along * M[5];
        q = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1); ox *= q; oy *= q; oz *= q;
        vx = ox * m0 + oy * m1 + oz * m2; vy = ox * m3 + oy * m4 + oz * m5; vz = ox * m6 + oy * m7 + oz * m8;
      }
      const aa = vx * vx + vz * vz, bb = px * vx + pz * vz;
      let way = 0, ends = true;
      if (aa > 1e-9) {
        const dd = bb * bb - aa * cc;
        if (dd <= 0) continue;
        const w = Math.sqrt(dd), t = (w - bb) / aa, h = py + t * vy;
        if (h >= -H && h <= H) { ends = false; way = (-bb - w) / aa > gap ? 0 : t; }
        else py += h > H ? -H : H;
      } else { if (cc >= 0) continue; py += vy > 0 ? -H : H; }
      if (ends) { const e2 = aa + vy * vy, f2 = bb + py * vy, d2 = f2 * f2 - e2 * (cc + py * py); if (d2 <= 0) continue; const w = Math.sqrt(d2); if ((-f2 - w) / e2 > gap) continue; way = (w - f2) / e2; }
      if (way <= 0) continue;
      // Not further than a leg is thick: what lies beyond belongs to another part of the cloth.
      if (way > most) way = most;
      met = true;
      const lift = Math.min(way / (e * e + g * g + (top ? a * a + b * b : 0)), way * 2.6) * this.firm, mx = ox * lift, my = oy * lift, mz = oz * lift;
      X[i] += mx * e; X[i + 1] += my * e; X[i + 2] += mz * e; X[j] += mx * g; X[j + 1] += my * g; X[j + 2] += mz * g;
      if (top) { X[i - 3] += mx * a; X[i - 2] += my * a; X[i - 1] += mz * a; X[j - 3] += mx * b; X[j - 2] += my * b; X[j - 1] += mz * b; }
      pa = gx * X[i - 3] + gy * X[i - 2] + gz * X[i - 1] - past; pb = gx * X[j - 3] + gy * X[j - 2] + gz * X[j - 1] - past; pe = gx * X[i] + gy * X[i + 1] + gz * X[i + 2] - past; pg = gx * X[j] + gy * X[j + 1] + gz * X[j + 2] - past;
    }
    if (met) { if (!touch[c * L + l]) touch[c * L + l] = 1; if (!touch[d * L + l]) touch[d * L + l] = 1; }
    return met;
  }
  /** The net's turns go into the joints. */
  private write() {
    const { net, n, L, q, back } = this, { X, joints, first, parent } = net, { world, place, local } = this.b;
    for (let c = 0; c < n; c++) {
      let up = world[parent];
      for (let l = 1; l < L; l++) {
        this.frame(q, X, c, l, this.side);
        const k = (c * L + l) * 4, bx = back[k], by = back[k + 1], bz = back[k + 2], bw = back[k + 3], ax = q[0], ay = q[1], az = q[2], aw = q[3], j = joints[c][l - 1], t = j * 4, w = world[j], at = place[j], p = (first[c] + l - 1) * 3;
        const wx = aw * bx + ax * bw + ay * bz - az * by, wy = aw * by - ax * bz + ay * bw + az * bx, wz = aw * bz + ax * by - ay * bx + az * bw, ww = aw * bw - ax * bx - ay * by - az * bz, px = up[0], py = up[1], pz = up[2], pw = up[3];
        local[t] = pw * wx - px * ww - py * wz + pz * wy; local[t + 1] = pw * wy + px * wz - py * ww - pz * wx; local[t + 2] = pw * wz - px * wy + py * wx - pz * ww; local[t + 3] = pw * ww + px * wx + py * wy + pz * wz;
        w[0] = wx; w[1] = wy; w[2] = wz; w[3] = ww; at[0] = X[p]; at[1] = X[p + 1]; at[2] = X[p + 2];
        up = w;
      }
    }
  }
}
