// Per-vertex data the materials need, measured once on the bind pose (a game build would bake it):
//   _rest  bind position in metres (cloth weave, pores)      _info  curvature in 1/m, closeness to the eyeball, |x| and |y| of the rest normal
//   tangent  hair: along the lock, eye: its own X axis        _eye   position in the unit eyeball
import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Mesh, SkinnedMesh, Vector3 } from 'three/webgpu';

export type Ball = { centre: Vector3; radius: number };
/** Bind-pose matrix of every vertex, geometry space to metres. */
function matrices(mesh: Mesh, stage: Matrix4) {
  const out = new Matrix4(),
    skin = (mesh as SkinnedMesh).isSkinnedMesh ? (mesh as SkinnedMesh) : undefined;
  mesh.updateWorldMatrix(true, false);
  const { skinIndex, skinWeight } = mesh.geometry.attributes, joints: Matrix4[] = [];
  return (i: number) => {
    if (!skin) return out.copy(stage).multiply(mesh.matrixWorld);
    out.elements.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (!w) continue;
      const b = skinIndex.getComponent(i, k);
      const m = (joints[b] ??= new Matrix4().multiplyMatrices(skin.skeleton.bones[b].matrixWorld, skin.skeleton.boneInverses[b]));
      for (let e = 0; e < 16; e++) out.elements[e] += m.elements[e] * w;
    }
    return out.multiply(skin.bindMatrix).premultiply(stage);
  };
}
export function restPositions(mesh: Mesh, stage: Matrix4) {
  const at = matrices(mesh, stage),
    p = mesh.geometry.attributes.position,
    rest = new Float32Array(p.count * 3),
    v = new Vector3();
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(at(i)).toArray(rest, i * 3);
  return rest;
}
type Topology = { of: Uint32Array; points: Float32Array; normals: Float32Array; edges: Uint32Array };
/** Vertices split at texture seams become one point again. */
function weld(rest: Float32Array, index: ArrayLike<number>): Topology {
  const n = rest.length / 3,
    of = new Uint32Array(n),
    seen = new Map<string, number>(),
    pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map(k => Math.round(rest[i * 3 + k] * 2e4)).join();
    let id = seen.get(key);
    if (id === undefined) {
      seen.set(key, (id = pts.length / 3));
      pts.push(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    }
    of[i] = id;
  }
  const points = new Float32Array(pts),
    normals = new Float32Array(pts.length),
    pairs = new Set<number>(),
    count = pts.length / 3;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const ids = [of[index[t]], of[index[t + 1]], of[index[t + 2]]];
    a.fromArray(points, ids[0] * 3);
    b.fromArray(points, ids[1] * 3).sub(a);
    c.fromArray(points, ids[2] * 3).sub(a);
    b.cross(c);
    for (let k = 0; k < 3; k++) {
      for (let e = 0; e < 3; e++) normals[ids[k] * 3 + e] += b.getComponent(e);
      const x = ids[k],
        y = ids[(k + 1) % 3];
      if (x !== y) pairs.add(Math.min(x, y) * count + Math.max(x, y));
    }
  }
  for (let i = 0; i < count; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) normals[i * 3 + k] /= l;
  }
  const edges = new Uint32Array(pairs.size * 2);
  let e = 0;
  for (const p of pairs) {
    edges[e++] = Math.floor(p / count);
    edges[e++] = p % count;
  }
  return { of, points, normals, edges };
}
function curvature({ points, normals, edges }: Topology) {
  const n = points.length / 3;
  let h = new Float32Array(n);
  const w = new Float32Array(n);
  for (let e = 0; e < edges.length; e += 2) {
    const i = edges[e] * 3,
      j = edges[e + 1] * 3;
    let dn = 0,
      l = 0;
    for (let k = 0; k < 3; k++) {
      const d = points[j + k] - points[i + k];
      dn += (normals[j + k] - normals[i + k]) * d;
      l += d * d;
    }
    const c = dn / Math.max(l, 1e-8);
    for (const v of [edges[e], edges[e + 1]]) {
      h[v] += c;
      w[v]++;
    }
  }
  for (let i = 0; i < n; i++) h[i] /= w[i] || 1;
  for (let pass = 0; pass < 3; pass++) {
    const s = Float32Array.from(h, v => v * 2),
      c = new Float32Array(n).fill(2);
    for (let e = 0; e < edges.length; e += 2) {
      s[edges[e]] += h[edges[e + 1]];
      s[edges[e + 1]] += h[edges[e]];
      c[edges[e]]++;
      c[edges[e + 1]]++;
    }
    h = s.map((v, i) => v / c[i]);
  }
  return h;
}
/** A lock of hair bends across, hardly along: its direction is that of the smallest curvature, evened out over the neighbours. */
function flow({ points, normals, edges }: Topology) {
  const n = points.length / 3,
    shape = new Float32Array(n * 6);
  const add = (v: number, x: number, y: number, z: number, k: number, to = shape) => {
    to[v * 6] += x * x * k;
    to[v * 6 + 1] += y * y * k;
    to[v * 6 + 2] += z * z * k;
    to[v * 6 + 3] += x * y * k;
    to[v * 6 + 4] += y * z * k;
    to[v * 6 + 5] += x * z * k;
  };
  for (let e = 0; e < edges.length; e += 2) {
    const i = edges[e] * 3,
      j = edges[e + 1] * 3;
    const x = points[j] - points[i],
      y = points[j + 1] - points[i + 1],
      z = points[j + 2] - points[i + 2],
      l = Math.max(Math.hypot(x, y, z), 1e-5);
    const c = Math.abs(((normals[j] - normals[i]) * x + (normals[j + 1] - normals[i + 1]) * y + (normals[j + 2] - normals[i + 2]) * z) / (l * l));
    for (const v of [edges[e], edges[e + 1]]) add(v, x / l, y / l, z / l, c);
  }
  const N = new Vector3(),
    A = new Vector3(),
    B = new Vector3(),
    T = new Vector3();
  let line = new Float32Array(n * 6);
  const quad = (m: Float32Array, v: number, p: Vector3, q: Vector3) =>
    m[v * 6] * p.x * q.x + m[v * 6 + 1] * p.y * q.y + m[v * 6 + 2] * p.z * q.z +
    m[v * 6 + 3] * (p.x * q.y + p.y * q.x) + m[v * 6 + 4] * (p.y * q.z + p.z * q.y) + m[v * 6 + 5] * (p.x * q.z + p.z * q.x);
  /** Direction of the largest or smallest value of the form in the tangent plane, and how clear it is. */
  const axis = (m: Float32Array, v: number, largest: boolean) => {
    N.fromArray(normals, v * 3);
    A.set(0, -1, 0).addScaledVector(N, N.y);
    if (A.lengthSq() < 0.01) A.set(0, 0, 1).addScaledVector(N, -N.z);
    A.normalize();
    B.crossVectors(N, A);
    const a = quad(m, v, A, A),
      b = quad(m, v, A, B),
      c = quad(m, v, B, B);
    let t = 0.5 * Math.atan2(2 * b, a - c);
    if (!largest) t += Math.PI / 2;
    T.copy(A).multiplyScalar(Math.cos(t)).addScaledVector(B, Math.sin(t));
    return Math.hypot(a - c, 2 * b) / (Math.abs(a + c) + 1e-6);
  };
  for (let v = 0; v < n; v++) {
    const sure = axis(shape, v, false);
    add(v, T.x, T.y, T.z, sure + 0.02, line);
    add(v, A.x, A.y, A.z, 0.05, line); // hair hangs where nothing else speaks
  }
  for (let pass = 0; pass < 6; pass++) {
    const next = line.slice();
    for (let e = 0; e < edges.length; e += 2)
      for (let k = 0; k < 6; k++) {
        next[edges[e] * 6 + k] += line[edges[e + 1] * 6 + k] * 0.5;
        next[edges[e + 1] * 6 + k] += line[edges[e] * 6 + k] * 0.5;
      }
    for (let v = 0; v < n; v++) {
      const s = next[v * 6] + next[v * 6 + 1] + next[v * 6 + 2] || 1;
      for (let k = 0; k < 6; k++) next[v * 6 + k] /= s;
    }
    line = next;
  }
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    axis(line, v, true);
    if (T.y > 0) T.negate();
    T.toArray(out, v * 3);
  }
  return out;
}
/** How wide the hole in each eyeball is, in radii (left at +X). A pinhole does no harm; an open back gives a wrong middle, and the iris slides off. */
export function holes(rest: Float32Array, index: ArrayLike<number>) {
  const { of, points } = weld(rest, index), used = new Map<string, number>(), lo = [new Vector3(1e9, 1e9, 1e9), new Vector3(1e9, 1e9, 1e9)], hi = lo.map(v => v.clone().negate()), v = new Vector3(), own = balls(rest);
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = of[index[i + k]], b = of[index[i + ((k + 1) % 3)]], key = a < b ? a + '-' + b : b + '-' + a;
    if (a !== b) used.set(key, (used.get(key) ?? 0) + 1);
  }
  for (const [key, n] of used) if (n === 1) for (const i of key.split('-').map(Number)) { v.fromArray(points, i * 3); lo[v.x > 0 ? 0 : 1].min(v); hi[v.x > 0 ? 0 : 1].max(v); }
  return own.map((b, i) => (b && hi[i].x > lo[i].x ? Math.max(hi[i].x - lo[i].x, hi[i].y - lo[i].y) / b.radius : 0));
}
function ball(rest: Float32Array, pick: (x: number) => boolean): Ball | undefined {
  const lo = new Vector3(1, 1, 1).multiplyScalar(1e9),
    hi = lo.clone().negate(),
    v = new Vector3();
  let any = false;
  for (let i = 0; i < rest.length; i += 3) {
    if (!pick(rest[i])) continue;
    any = true;
    v.fromArray(rest, i);
    lo.min(v);
    hi.max(v);
  }
  // The front is flattened or bulged by the cornea, so width and height give the ball and its back gives the depth.
  const radius = Math.max(hi.x - lo.x, hi.y - lo.y) / 2;
  return any ? { centre: new Vector3((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, Math.max(lo.z + radius, hi.z - radius)), radius } : undefined;
}
/** Eyeballs of one mesh: the left one at +X, the right one at -X (or only one of them). */
export const balls = (rest: Float32Array) => [ball(rest, x => x > 0), ball(rest, x => x <= 0)];

/**
 * Where the upper lid ends in front of a ball: y = a + b x + c x x in radii, from the skin that lies on the ball. In a column over x
 * the opening is the widest gap between points; the lid begins above it.
 */
export function lidEdge(ball: Ball, skins: Float32Array[]): Vector3 | undefined {
  const columns = Array.from({ length: 9 }, () => [] as number[]), v = new Vector3();
  for (const rest of skins)
    for (let i = 0; i < rest.length; i += 3) {
      v.fromArray(rest, i).sub(ball.centre).divideScalar(ball.radius);
      const l = v.length(), c = Math.floor((v.x + 0.72) / 0.16);
      if (l > 0.97 && l < 1.14 && v.z > 0.15 && c >= 0 && c < 9) columns[c].push(v.y);
    }
  const m = [0, 0, 0, 0, 0], r = [0, 0, 0];
  let found = 0;
  columns.forEach((ys, c) => {
    ys.sort((a, b) => a - b);
    let wide = 0.12, top = 0;
    for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > wide && ys[i] > -0.2) { wide = ys[i] - ys[i - 1]; top = ys[i]; }
    if (wide === 0.12) return;
    found++;
    const x = c * 0.16 - 0.64;
    for (let k = 0; k < 5; k++) m[k] += x ** k;
    for (let k = 0; k < 3; k++) r[k] += top * x ** k;
  });
  if (found < 4) return undefined;
  // Least squares by Cramer's rule.
  const det = (a: number[]) => a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]);
  const M = [m[0], m[1], m[2], m[1], m[2], m[3], m[2], m[3], m[4]], d = det(M);
  if (Math.abs(d) < 1e-7) return undefined;
  const solved = [0, 1, 2].map(k => det(M.map((x, i) => (i % 3 === k ? r[Math.floor(i / 3)] : x))) / d);
  return new Vector3(solved[0], solved[1], solved[2]);
}
/** Normals across texture seams, for meshes that have none or split ones. */
export function smooth(mesh: Mesh, stage: Matrix4, rest: Float32Array) {
  const g = mesh.geometry,
    shape = weld(rest, g.index!.array),
    at = matrices(mesh, stage),
    back = new Matrix3(),
    v = new Vector3(),
    normal = new Float32Array(rest.length);
  for (let i = 0; i < rest.length / 3; i++) {
    back.setFromMatrix4(at(i)).invert();
    v.fromArray(shape.normals, shape.of[i] * 3).applyMatrix3(back).normalize().toArray(normal, i * 3);
  }
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  return shape.of;
}
export function prepare(mesh: Mesh, stage: Matrix4, rest: Float32Array, kind: string, eyes: Ball[], splay = 0, far = false, /** `eyes` are those of the whole mesh, of which this is a part. */ known = false) {
  const g = mesh.geometry as BufferGeometry,
    n = rest.length / 3;
  g.setAttribute('_rest', new BufferAttribute(rest, 3));
  if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
  const at = matrices(mesh, stage),
    back = new Matrix3(),
    v = new Vector3();
  if (kind === 'eye' || kind === 'emissive') {
    const own = known && eyes.length === 2 ? eyes : balls(rest),
      eye = new Float32Array(n * 3),
      side = new Float32Array(n),
      normal = new Float32Array(n * 3),
      tangent = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const b = own[rest[i * 3] > 0 ? 0 : 1]!;
      side[i] = rest[i * 3] > 0 ? 1 : -1;
      // `splay` turns the painted front of each eye outwards; the ball itself stays.
      const turn = rest[i * 3] > 0 ? splay : -splay, c = Math.cos(turn), s = Math.sin(turn);
      v.fromArray(rest, i * 3).sub(b.centre).divideScalar(b.radius);
      eye.set([v.x * c - v.z * s, v.y, v.x * s + v.z * c], i * 3);
      back.setFromMatrix4(at(i)).invert();
      v.applyMatrix3(back).normalize().toArray(normal, i * 3);
      v.set(c, 0, -s).applyMatrix3(back).normalize().toArray(tangent, i * 4);
      tangent[i * 4 + 3] = 1;
    }
    g.setAttribute('_eye', new BufferAttribute(eye, 3));
    g.setAttribute('_side', new BufferAttribute(side, 1));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('tangent', new BufferAttribute(tangent, 4));
    delete g.morphAttributes.normal;
    return;
  }
  // A packed figure brings what was measured on all of its corners (filmpack/fit.ts).
  const { _curve: curve, _lie: lie } = g.attributes, combed = kind === 'hair' || (far && kind === 'figure');
  const shape = (kind === 'skin' && !curve) || (combed && !lie) ? weld(rest, g.index!.array) : undefined;
  if (!g.attributes.normal) smooth(mesh, stage, rest);
  const info = new Float32Array(n * 4),
    h = kind === 'skin' && !curve ? curvature(shape!) : undefined;
  for (let i = 0; i < n; i++) {
    if (h) info[i * 4] = h[shape!.of[i]];
    else if (curve) info[i * 4] = curve.getX(i);
    let wet = 0;
    if (kind === 'skin')
      for (const e of eyes) {
        const d = v.fromArray(rest, i * 3).distanceTo(e.centre) / e.radius;
        if (rest[i * 3 + 2] > e.centre.z) wet = Math.max(wet, 1 - Math.min(1, Math.max(0, (d - 1.0) / 0.09)));
      }
    info[i * 4 + 1] = wet;
    info[i * 4 + 2] = Math.abs(g.attributes.normal.getX(i)); // smooth direction at rest, for patterns projected from three sides
    info[i * 4 + 3] = Math.abs(g.attributes.normal.getY(i));
  }
  g.setAttribute('_info', new BufferAttribute(info, 4));
  g.deleteAttribute('tangent');
  g.deleteAttribute('_curve');
  g.deleteAttribute('_lie');
  if (lie) g.setAttribute('tangent', lie);
  else if (combed) {
    const t = flow(shape!),
      tangent = new Float32Array(n * 4),
      given = g.attributes._flow;
    for (let i = 0; i < n; i++) {
      back.setFromMatrix4(at(i)).invert();
      if (given) v.fromBufferAttribute(given, i);
      if (!given || !v.lengthSq()) v.fromArray(t, shape!.of[i] * 3).applyMatrix3(back);
      v.normalize().toArray(tangent, i * 4);
      tangent[i * 4 + 3] = 1;
    }
    g.setAttribute('tangent', new BufferAttribute(tangent, 4));
  }
}
