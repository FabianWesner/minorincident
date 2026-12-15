import type { Primitive } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Vector3 } from 'three';

type Island = { faces: number[]; area: number };

/** Separate disconnected costume pieces before collapse. The position remap
 * keeps the two sides of a hard normal seam in the same piece. */
function islands(indices: Uint32Array, points: Float32Array): Island[] {
  const parent = MeshoptSimplifier.generatePositionRemap(points, 3);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const join = root(indices[i]);
    parent[root(indices[i + 1])] = join;
    parent[root(indices[i + 2])] = join;
  }
  const groups = new Map<number, Island>();
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const first = root(indices[i]);
    const piece = groups.get(first) ?? { faces: [], area: 0 };
    groups.set(first, piece);
    a.fromArray(points, indices[i] * 3);
    b.fromArray(points, indices[i + 1] * 3);
    c.fromArray(points, indices[i + 2] * 3);
    piece.area += b.sub(a).cross(c.sub(a)).length();
    piece.faces.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  return [...groups.values()].sort((a, b) => b.area - a.area);
}

/** Preserve large silhouettes and their exact joint weights. Whole-assembly
 * pruning removes disconnected paws and heads before thin, noisy details. */
export function reduceSkin(body: Primitive, triangles: number): void {
  const indices = body.getIndices()!;
  const points = body.getAttribute('POSITION')!.getArray() as Float32Array;
  const source = Uint32Array.from(indices.getArray()!);
  const pieces = islands(source, points);
  // Silhouette witnesses on the six sides survive even on an animal with
  // a narrow neck or tail. Select whole pieces, then protect only those tips.
  const locked = new Uint8Array(points.length / 3);
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [-1, 1]) {
      let tip = source[0];
      for (const i of source) if ((points[3 * i + axis] - points[3 * tip + axis]) * sign > 0) tip = i;
      locked[tip] = 1;
    }
  const silhouette = new Set(pieces.filter(p => p.faces.some(i => locked[i])));
  const joints = body.getAttribute('JOINTS_0')!;
  const represented = new Set<number>();
  const structure = new Set<Island>();
  for (const p of pieces) {
    const bone = joints.getElement(p.faces[0], [])[0];
    if (!represented.has(bone)) structure.add(p);
    represented.add(bone);
  }
  // The emissive eyes are small disconnected islands. Reserve their share
  // before spending the remaining budget on fur, pads and folded clothing.
  const roles = body.getAttribute('_ROLE');
  const eyeRole = 2;
  const featureRole = -7;
  const patternRole = -8;
  const supportRole = -9;
  const supports = new Set(pieces.filter(p => roles?.getScalar(p.faces[0]) === supportRole));
  const patterned = new Set(pieces.filter(p => roles?.getScalar(p.faces[0]) === patternRole));
  // Allow enough rings for alternating light and dark bands across the back.
  const colors = body.getAttribute('COLOR_0');
  const contrast = patterned.size ? Float32Array.from({ length: points.length / 3 }, (_, i) => colors!.getElement(i, [])[0]) : null;
  const stripeWeight = 22;
  for (const piece of patterned) piece.area *= stripeWeight ** 2;
  const features = new Set(pieces.filter(p => roles?.getScalar(p.faces[0]) === featureRole));
  const jawRole = -11;
  const jaw = new Set(pieces.filter(p => roles?.getScalar(p.faces[0]) === jawRole));
  const eyes = new Set(features.size || jaw.size ? pieces.filter(p => roles?.getScalar(p.faces[0]) === eyeRole) : []);
  // Humanoid costumes have a large number of tiny isolated teeth, stains and
  // hair locks. Keep round limbs before spending faces on those accents.
  const costume = jaw.size > 0;
  const costumeFaces = triangles >= 330 ? 20 : 13;
  if (costume) lockJointExtents(structure, points, locked);
  function priority(p: Island) {
    if (silhouette.has(p)) return 4;
    if (eyes.has(p) || jaw.has(p)) return 3;
    if (supports.has(p)) return 2.5;
    if (features.has(p) && structure.has(p)) return 2;
    if (structure.has(p)) return 1;
    return features.has(p) ? 0.5 : 0;
  }
  pieces.sort((a, b) => priority(b) - priority(a));
  const minimumFaces = 6;
  // Reserve rounder cross sections for faces and continuous tails.
  const averageFaces = costume ? costumeFaces : patterned.size ? 17 : features.size && triangles > 400 ? 12 : 9;
  const required = costume ? new Set([...structure, ...silhouette, ...eyes, ...jaw]).size : 1;
  const kept = pieces.slice(0, Math.max(required, Math.floor(triangles / averageFaces)));
  const result: number[] = [];
  let weight = kept.reduce((sum, piece) => sum + Math.sqrt(piece.area), 0);
  for (const [i, piece] of kept.entries()) {
    const remaining = triangles - result.length / 3;
    if (remaining < minimumFaces) break;
    const reserve = Math.min(remaining, (kept.length - i) * minimumFaces);
    const share = Math.sqrt(piece.area);
    const target = Math.min(remaining, minimumFaces + Math.round(((remaining - reserve) * share) / weight));
    weight -= share;
    const faces = Uint32Array.from(piece.faces);
    const pattern = patterned.has(piece) ? contrast : null;
    const [reduced] =
      faces.length <= 3 * target
        ? [faces]
        : MeshoptSimplifier.simplifyWithAttributes(
            faces,
            points,
            3,
            pattern ?? points,
            pattern ? 1 : 3,
            pattern ? [0.35] : [0, 0, 0],
            locked,
            3 * target,
            1,
            ['Sparse', 'RegularizeLight'],
          );
    if (reduced.length / 3 <= remaining) result.push(...reduced);
  }
  if (!result.length) throw Error('Cannot retain a silhouette within this triangle budget');
  indices.setArray(Uint32Array.from(result));
}

// Preserve the long axis of each bone's main shell. Otherwise a reduced
// forearm or shin can collapse away from the adjacent joint in a bend.
function lockJointExtents(structure: Set<Island>, points: Float32Array, locked: Uint8Array) {
  for (const piece of structure) {
    let span = 0,
      first = 0,
      last = 0;
    for (let axis = 0; axis < 3; axis++) {
      let lo = piece.faces[0],
        hi = lo;
      for (const i of piece.faces) {
        if (points[i * 3 + axis] < points[lo * 3 + axis]) lo = i;
        if (points[i * 3 + axis] > points[hi * 3 + axis]) hi = i;
      }
      const extent = points[hi * 3 + axis] - points[lo * 3 + axis];
      if (extent > span) {
        span = extent;
        first = lo;
        last = hi;
      }
    }
    locked[first] = locked[last] = 1;
  }
}
