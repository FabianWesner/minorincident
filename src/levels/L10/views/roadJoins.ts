/**
 * Joined road ribbons (PO L10 6cfd8e02: "Why is this not a regular road curve?"). Straight strips that merely overlapped at a
 * corner left a hard right angle with the kerb, verge and lane lines cut off and painted twice. Every span end now meets its
 * neighbours properly:
 *  - a bend between two spans becomes one continuous curve (concentric for the verge and the asphalt, lane lines follow it);
 *  - a junction (three or more spans, or a span ending on the side of another) runs the straight road through and butts the side
 *    roads against its kerb line, so its lane lines never cross the mouth and nothing is painted twice (a junction without a
 *    straight run, such as a Y, gets one shared patch);
 *  - collinear neighbours butt flush; a dead end keeps its one-half-width run-out.
 * Visual only: the nav/route polylines are untouched (a bend's centre-line corner stays on the curve's asphalt, see `bendR`).
 * Pure geometry (no three.js) so tests can run it.
 */
export type Pt = [number, number];
export type Span = { a: Pt; b: Pt; width: number };
export interface Ribbon {
  pos: number[];
  uv: number[];
  tris: number[];
}

/** Verge strip each side of the asphalt (CureRoad `shoulder`); a bend's radius always clears it so both surfaces stay concentric. */
export const shoulderM = 1.65;
const clearM = 0.3,
  minLegM = 0.05,
  stepRad = Math.PI / 14;

type Arm = { seg: number; end: 0 | 1; dir: Pt; len: number; half: number };
type Kind = 'dead' | 'straight' | 'bend' | 'tee' | 'junction';
interface Node {
  at: Pt;
  arms: Arm[];
  kind: Kind;
  r: number;
  /** A tee: indices (into arms) of the straight pair that runs through, and its half width (verge included on the verge surface). */
  through?: [number, number];
  throughHalf?: number;
}
const key = (p: Pt) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const len = (a: Pt) => Math.hypot(a[0], a[1]);
const unit = (a: Pt): Pt => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l];
};

/** Centre-line radius of a bend of a `width` road: big enough to keep the widened verge's inner edge open, and small enough that
 * the corner point of the (unchanged) route polyline still lies on the curve's asphalt: r (sqrt 2 - 1) <= half. */
export const bendR = (width: number) => Math.max(width / 2 + shoulderM + clearM, width);

/** Splits spans where another span ends on their side, and drops exact duplicates. */
function normalise(spans: readonly Span[]): Span[] {
  const seen = new Set<string>();
  const list: Span[] = [];
  for (const s of spans) {
    if (len(sub(s.b, s.a)) < 1e-6) continue;
    const k = [key(s.a), key(s.b)].sort().join('|') + '|' + s.width;
    if (seen.has(k)) continue;
    seen.add(k);
    // One travel direction per run (west to east, else north to south), so collinear neighbours share one texture phase.
    const flip = s.b[0] < s.a[0] - 1e-9 || (Math.abs(s.b[0] - s.a[0]) < 1e-9 && s.b[1] < s.a[1]);
    list.push(flip ? { a: s.b, b: s.a, width: s.width } : s);
  }
  const ends = list.flatMap(s => [s.a, s.b]);
  const out: Span[] = [];
  for (const s of list) {
    const d = sub(s.b, s.a),
      l = len(d);
    const cuts = ends
      .map(p => {
        const t = dot(sub(p, s.a), d) / (l * l);
        const off = Math.hypot(p[0] - s.a[0] - d[0] * t, p[1] - s.a[1] - d[1] * t);
        return t * l > 0.2 && t * l < l - 0.2 && off < 0.01 ? t : -1;
      })
      .filter(t => t > 0)
      .sort((x, y) => x - y);
    let prev = s.a;
    for (const t of [...new Set(cuts)]) {
      const p: Pt = [s.a[0] + d[0] * t, s.a[1] + d[1] * t];
      out.push({ a: prev, b: p, width: s.width });
      prev = p;
    }
    out.push({ a: prev, b: s.b, width: s.width });
  }
  return out;
}

function classify(segs: Span[], widen: number): Map<string, Node> {
  const nodes = new Map<string, Node>();
  segs.forEach((s, i) => {
    for (const end of [0, 1] as const) {
      const at = end ? s.b : s.a,
        other = end ? s.a : s.b;
      const k = key(at);
      const n = nodes.get(k) ?? { at, arms: [], kind: 'dead' as Kind, r: 0 };
      n.arms.push({ seg: i, end, dir: unit(sub(other, at)), len: len(sub(other, at)), half: s.width / 2 + widen });
      nodes.set(k, n);
    }
  });
  for (const n of nodes.values()) {
    if (n.arms.length === 1) n.kind = 'dead';
    else if (n.arms.length > 2) {
      n.kind = 'junction';
      let best = -1;
      n.arms.forEach((p, i) =>
        n.arms.forEach((q, j) => {
          if (j > i && dot(p.dir, q.dir) < -0.9999 && p.half + q.half > best) {
            best = p.half + q.half;
            n.kind = 'tee';
            n.through = [i, j];
            n.throughHalf = (p.half + q.half) / 2;
          }
        }),
      );
    } else {
      const [p, q] = n.arms;
      if (dot(p.dir, q.dir) < -0.9999) n.kind = 'straight';
      else n.kind = 'bend';
    }
  }
  // Bends: radius limited by the legs (a leg shared with another bend gives each half), else fall back to a junction patch.
  for (let round = 0; round < 3; round++)
    for (const n of nodes.values()) {
      if (n.kind !== 'bend') continue;
      const [p, q] = n.arms;
      const theta = Math.acos(Math.max(-1, Math.min(1, dot(p.dir, q.dir))));
      const want = bendR(segs[p.seg].width);
      let r = want;
      for (const arm of n.arms) {
        const far = nodes.get(key(segs[arm.seg][arm.end ? 'a' : 'b']))!;
        const farArm = far.arms.find(a => a.seg === arm.seg && a.end !== arm.end)!;
        const room = far.kind === 'bend' ? arm.len / 2 : arm.len - Math.max(0, trim(far, farArm));
        r = Math.min(r, room * Math.tan(theta / 2));
      }
      n.r = r;
      if (r < segs[p.seg].width / 2 + shoulderM + clearM) n.kind = 'junction';
    }
  return nodes;
}

/** How far from its node a span arm stops (negative: a dead end runs out past its end by one half-width). */
function trim(node: Node, arm: Arm): number {
  if (node.kind === 'dead') return -arm.half;
  if (node.kind === 'straight') return 0;
  if (node.kind === 'junction') return arm.half;
  if (node.kind === 'tee')
    return node.through!.includes(node.arms.findIndex(a => a.seg === arm.seg && a.end === arm.end)) ? 0 : node.throughHalf!;
  const [p, q] = node.arms;
  return node.r / Math.tan(Math.acos(Math.max(-1, Math.min(1, dot(p.dir, q.dir)))) / 2);
}

/** The shared patch of a junction: each arm ends on the patch edge; reflex gaps (a bend that fell back) close at the outer corner. */
function junctionPatch(node: Node, y: number, { pos, uv, tris }: Ribbon): void {
  const arms = [...node.arms].sort((m, o) => Math.atan2(m.dir[1], m.dir[0]) - Math.atan2(o.dir[1], o.dir[0]));
  const ring: Pt[] = [];
  arms.forEach((arm, i) => {
    const d = trim(node, arm),
      n: Pt = [-arm.dir[1], arm.dir[0]];
    const c: Pt = [node.at[0] + arm.dir[0] * d, node.at[1] + arm.dir[1] * d];
    // Counter-clockwise order of arms: the clockwise-side corner first.
    const cw: Pt = [c[0] - n[0] * arm.half, c[1] - n[1] * arm.half],
      ccw: Pt = [c[0] + n[0] * arm.half, c[1] + n[1] * arm.half];
    ring.push(cw, ccw);
    // A reflex gap (a bend that fell back to a patch): close it at the corner where the two outer edges meet.
    const next = arms[(i + 1) % arms.length];
    const gap = (Math.atan2(next.dir[1], next.dir[0]) - Math.atan2(arm.dir[1], arm.dir[0]) + 4 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
    if (gap > Math.PI + 1e-6) {
      const dn = trim(node, next),
        nn: Pt = [-next.dir[1], next.dir[0]];
      const cn: Pt = [node.at[0] + next.dir[0] * dn, node.at[1] + next.dir[1] * dn];
      const q: Pt = [cn[0] - nn[0] * next.half, cn[1] - nn[1] * next.half];
      const det = arm.dir[0] * -next.dir[1] - arm.dir[1] * -next.dir[0];
      if (Math.abs(det) > 1e-6) {
        const s = ((q[0] - ccw[0]) * -next.dir[1] - (q[1] - ccw[1]) * -next.dir[0]) / det;
        ring.push([ccw[0] + arm.dir[0] * s, ccw[1] + arm.dir[1] * s]);
      }
    }
  });
  const centre = pos.length / 3;
  pos.push(node.at[0], y, node.at[1]);
  uv.push(0.5, 0.5);
  for (const [x, z] of ring) {
    pos.push(x, y, z);
    uv.push(0.5, 0.5);
  }
  for (let k = 0; k < ring.length; k++) {
    const a = centre + 1 + k,
      b = centre + 1 + ((k + 1) % ring.length);
    const area =
      (ring[(k + 1) % ring.length][0] - node.at[0]) * (ring[k][1] - node.at[1]) -
      (ring[(k + 1) % ring.length][1] - node.at[1]) * (ring[k][0] - node.at[0]);
    if (Math.abs(area) < 1e-9) continue;
    // Upward-facing winding (the straight runs use (s, s+2, s+1)).
    if (area > 0) tris.push(centre, a, b);
    else tris.push(centre, b, a);
  }
}

/** Builds the ribbon of `spans` at height `y` (north-south straight runs sit `jointM` higher, as before). */
export function roadRibbon(spans: readonly Span[], y: number, widen: number, repeatM: number, jointM = 0.001): Ribbon {
  const pos: number[] = [],
    uv: number[] = [],
    tris: number[] = [];
  const out: Ribbon = { pos, uv, tris };
  const segs = normalise(spans);
  const nodes = classify(segs, widen);
  const push = (c: Pt, n: Pt, half: number, yy: number, u: number) => {
    for (const side of [1, -1]) {
      pos.push(c[0] + n[0] * side * half, yy, c[1] + n[1] * side * half);
      uv.push(u, 0.5 - side / 2);
    }
  };
  const strip = (from: number) => {
    const count = pos.length / 3 - from;
    for (let i = 0; i < count / 2 - 1; i++) {
      const s = from + i * 2;
      tris.push(s, s + 2, s + 1, s + 1, s + 2, s + 3);
    }
  };
  // Straight runs.
  segs.forEach((s, i) => {
    const d = unit(sub(s.b, s.a)),
      half = s.width / 2 + widen;
    const ta = trim(nodes.get(key(s.a))!, { seg: i, end: 0, dir: d, len: 0, half }),
      tb = trim(nodes.get(key(s.b))!, { seg: i, end: 1, dir: d, len: 0, half });
    const total = len(sub(s.b, s.a));
    if (total - ta - tb < minLegM) return;
    const n: Pt = [-d[1], d[0]],
      yy = y + (Math.abs(d[1]) > 0.5 ? jointM : 0);
    const from = pos.length / 3;
    for (const t of [ta, total - tb]) {
      const c: Pt = [s.a[0] + d[0] * t, s.a[1] + d[1] * t];
      push(c, n, half, yy, (c[0] * d[0] + c[1] * d[1]) / repeatM);
    }
    strip(from);
  });
  // Bends and junction patches.
  for (const node of nodes.values()) {
    if (node.kind === 'bend') {
      const [p, q] = node.arms;
      const half = p.half,
        t = trim(node, p),
        r = node.r;
      const t1: Pt = [node.at[0] + p.dir[0] * t, node.at[1] + p.dir[1] * t],
        t2: Pt = [node.at[0] + q.dir[0] * t, node.at[1] + q.dir[1] * t];
      const bis = unit([p.dir[0] + q.dir[0], p.dir[1] + q.dir[1]]);
      const theta = Math.acos(Math.max(-1, Math.min(1, dot(p.dir, q.dir))));
      const ctr: Pt = [node.at[0] + (bis[0] * r) / Math.sin(theta / 2), node.at[1] + (bis[1] * r) / Math.sin(theta / 2)];
      const a0 = Math.atan2(t1[1] - ctr[1], t1[0] - ctr[0]);
      let sweep = Math.atan2(t2[1] - ctr[1], t2[0] - ctr[0]) - a0;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const steps = Math.max(3, Math.ceil(Math.abs(sweep) / stepRad)),
        sgn = sweep > 0 ? 1 : -1;
      // Travel p -> q so the strip keeps the left-hand side convention of the straight runs.
      const u0 = (t1[0] * -p.dir[0] + t1[1] * -p.dir[1]) / repeatM;
      const from = pos.length / 3;
      // Orientation: straight runs travel a -> b; a bend is emitted travelling from arm p to arm q.
      for (let k = 0; k <= steps; k++) {
        const ang = a0 + (sweep * k) / steps;
        const c: Pt = [ctr[0] + Math.cos(ang) * r, ctr[1] + Math.sin(ang) * r];
        const tau: Pt = [-Math.sin(ang) * sgn, Math.cos(ang) * sgn];
        push(c, [-tau[1], tau[0]], half, y, u0 + (Math.abs(sweep) * r * k) / steps / repeatM);
      }
      strip(from);
    } else if (node.kind === 'junction') junctionPatch(node, y, out);
  }
  return { pos, uv, tris };
}

/** The join kind and bend radius of every node of `spans` (tests and QA). */
export function roadJoins(spans: readonly Span[]): { at: Pt; kind: Kind; arms: number; r: number }[] {
  return [...classify(normalise(spans), 0).values()].map(n => ({ at: n.at, kind: n.kind, arms: n.arms.length, r: n.r }));
}
