/**
 * Authored `col:` cuboid empties of collision GLBs, resolved into the asset's glTF (Y-up) frame.
 *
 * Blender scripts (tools/blender/sslib/colliders.py) store `size` in Blender XYZ (Z up); the glTF exporter converts the
 * empty's transform to Y-up but leaves the extras untouched. A few generated props store glTF XYZ instead
 * (`space: 'gltf'` when tools/assets/repair-prop-physics.ts wrote them; some older TS-built props without the flag).
 *
 * The old resolver chose per box by comparing each size with the whole asset's extents. When a box is smaller than the
 * asset on every axis (walls, piers, columns, steps) both orders score the same and the unswapped order won, so a
 * 4.4 m column became a 0.7 m slab hovering at head height (L6 "I can walk through the wall"). It also ignored parent
 * and node rotation/scale. Here one convention is resolved per asset (one authoring script writes every box of an
 * asset) from the delivered mesh: the convention whose boxes stay inside the mesh bounds, else Blender (the exporter
 * default). Every box is the world AABB of the oriented cuboid.
 */
export type Vec3 = [number, number, number];
export interface Box {
  min: Vec3;
  max: Vec3;
}
export type Convention = 'blender' | 'gltf';
interface GltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  extras?: Record<string, unknown>;
}
interface GltfAccessor {
  min?: number[];
  max?: number[];
  normalized?: boolean;
  componentType: number;
}
export interface GltfJson {
  nodes: GltfNode[];
  meshes?: { primitives: { attributes: Record<string, number> }[] }[];
  accessors?: GltfAccessor[];
}
/** Column-major 4x4, as glTF stores it. */
type Mat4 = number[];

function compose(node: GltfNode): Mat4 {
  if (node.matrix) return node.matrix.slice();
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1],
    [sx, sy, sz] = node.scale ?? [1, 1, 1],
    [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}
function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
function apply(m: Mat4, p: readonly number[]): Vec3 {
  return [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as Vec3;
}
/** World matrix of every node (scene roots are the nodes nobody parents). */
export function worldMatrices(json: GltfJson): Mat4[] {
  const parent = new Map<number, number>();
  json.nodes.forEach((n, i) => n.children?.forEach(c => parent.set(c, i)));
  const cache: Mat4[] = [];
  const world = (i: number): Mat4 => {
    if (cache[i]) return cache[i];
    const local = compose(json.nodes[i]),
      p = parent.get(i);
    return (cache[i] = p === undefined ? local : multiply(world(p), local));
  };
  return json.nodes.map((_, i) => world(i));
}
function boundsOf(points: Vec3[]): Box {
  const box: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const p of points)
    for (let a = 0; a < 3; a++) {
      box.min[a] = Math.min(box.min[a], p[a]);
      box.max[a] = Math.max(box.max[a], p[a]);
    }
  return box;
}
function corners(min: readonly number[], max: readonly number[]): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}
const normalizedScale: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
/** Bounds of the delivered mesh geometry (POSITION accessor min/max through each node's world matrix). */
export function meshBounds(json: GltfJson, worlds = worldMatrices(json)): Box | undefined {
  const points: Vec3[] = [];
  json.nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    for (const primitive of json.meshes?.[n.mesh]?.primitives ?? []) {
      const accessor = json.accessors?.[primitive.attributes.POSITION];
      if (!accessor?.min || !accessor.max) continue;
      const k = accessor.normalized ? (normalizedScale[accessor.componentType] ?? 1) : 1;
      const min = accessor.min.map(v => Math.max(-1, v / k)),
        max = accessor.max.map(v => v / k);
      for (const c of corners(min, max)) points.push(apply(worlds[i], c));
    }
  });
  return points.length ? boundsOf(points) : undefined;
}
/** Collider empties: `col:` nodes with a cuboid size. */
export function colliderNodes(json: GltfJson): number[] {
  return json.nodes.flatMap((n, i) => (n.name?.startsWith('col:') && Array.isArray(n.extras?.size) ? [i] : []));
}
/** Local half extents of a collider in its node's glTF frame for one size convention. */
export function localHalfExtents(size: readonly number[], convention: Convention): Vec3 {
  return (convention === 'gltf' ? [size[0], size[1], size[2]] : [size[0], size[2], size[1]]).map(v => v / 2) as Vec3;
}
/** World AABB (asset frame) of one collider node under one convention. */
export function colliderBox(json: GltfJson, worlds: Mat4[], index: number, convention: Convention): Box {
  const node = json.nodes[index],
    flagged = node.extras?.space === 'gltf' ? 'gltf' : convention,
    h = localHalfExtents(node.extras!.size as number[], flagged),
    box = boundsOf(corners([-h[0], -h[1], -h[2]], h).map(c => apply(worlds[index], c)));
  // Unrounded, like the previous bake, so unchanged boxes keep their exact digits; -0 is written as 0 by JSON anyway.
  const round = (v: number) => (v === 0 ? 0 : v);
  return { min: box.min.map(round) as Vec3, max: box.max.map(round) as Vec3 };
}
/** How far a box leaves the mesh bounds (m, summed over all six faces, with a small authoring tolerance). */
export function overflow(box: Box, mesh: Box): number {
  let sum = 0;
  for (let a = 0; a < 3; a++) {
    const slack = 0.05 + 0.03 * (mesh.max[a] - mesh.min[a]);
    sum += Math.max(0, mesh.min[a] - slack - box.min[a]) + Math.max(0, box.max[a] - mesh.max[a] - slack);
  }
  return sum;
}
export interface ConventionEvidence {
  convention: Convention;
  /** Summed overflow of every unflagged box per convention. */
  overflow: Record<Convention, number>;
  /** Unflagged boxes whose bottom sits on the mesh's lowest point per convention. */
  grounded: Record<Convention, number>;
  /** Which rule decided: mesh bounds, or the exporter default. Ground contact is reported only: vehicle chassis boxes
   * float above the wheels, so a few centimetres of ground gap does not tell the conventions apart (police sedan, jeep). */
  reason: 'bounds' | 'default' | 'flagged';
  /**
   * Default-resolved assets only: the convention under which the boxes' centre heights equal half their vertical size
   * (boxes resting on the asset origin), when that differs from the decision. Reported, never applied: vehicle chassis
   * boxes sit on a wheel offset, and the jeep's body rests on y 0 only in glTF order although glTF order makes it 1.48 m
   * wide against a 2.36 m mesh (Blender order: 2.1 m wide). physics-metadata prints it for a human look.
   */
  warning?: string;
}
/** One size convention per asset, decided by the delivered geometry (see module comment). */
export function resolveConvention(json: GltfJson, worlds = worldMatrices(json)): ConventionEvidence {
  const nodes = colliderNodes(json).filter(i => json.nodes[i].extras?.space !== 'gltf');
  const evidence: ConventionEvidence = {
    convention: 'blender',
    overflow: { blender: 0, gltf: 0 },
    grounded: { blender: 0, gltf: 0 },
    reason: nodes.length ? 'default' : 'flagged',
  };
  const mesh = meshBounds(json, worlds);
  if (!nodes.length || !mesh) return evidence;
  for (const convention of ['blender', 'gltf'] as const)
    for (const i of nodes) {
      const box = colliderBox(json, worlds, i, convention);
      evidence.overflow[convention] += overflow(box, mesh);
      if (Math.abs(box.min[1] - mesh.min[1]) < 0.03) evidence.grounded[convention]++;
    }
  const { overflow: o } = evidence;
  if (Math.abs(o.blender - o.gltf) > 1e-3)
    Object.assign(evidence, { convention: o.gltf < o.blender ? 'gltf' : 'blender', reason: 'bounds' });
  else {
    // Centre-height tiebreak candidate: which order puts the box bottoms on the asset origin (y 0 in the asset frame)?
    const resting = (convention: Convention) => nodes.filter(i => Math.abs(colliderBox(json, worlds, i, convention).min[1]) < 0.03).length;
    const blender = resting('blender'),
      gltf = resting('gltf');
    if (gltf > blender)
      evidence.warning = `default ${evidence.convention}, but ${gltf}/${nodes.length} boxes rest on y 0 only in glTF order (blender ${blender})`;
  }
  return evidence;
}
/** Every collider of a collision GLB in the asset frame. */
export function authoredColliders(json: GltfJson): Box[] {
  const worlds = worldMatrices(json),
    { convention } = resolveConvention(json, worlds);
  return colliderNodes(json).map(i => colliderBox(json, worlds, i, convention));
}
/** The glTF JSON chunk of a GLB file. */
export function glbJson(bytes: Buffer): GltfJson {
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as GltfJson;
}
