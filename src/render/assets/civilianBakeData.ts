import { BufferAttribute, BufferGeometry, Color, Group, Object3D, InterleavedBuffer, InterleavedBufferAttribute, Vector4 } from 'three';
import type { TypedArray } from 'three';
import type { PreparedCivilian } from '../npc/prepareCivilianGeometry';

import { packPoses, unpackPoses, type PoseSteps } from './poseCodec';

type ArraySpec = {
  name: string;
  size: number;
  length: number;
  uint?: boolean;
  /** Element type where it is not Float32. */
  type?: keyof typeof packed;
  /** Pose rows from `packPoses`. */
  steps?: PoseSteps;
  normalized?: boolean;
  stride?: number;
  offset?: number;
  shared?: string;
};
/** Element types a finished surface may use besides Float32 and the Uint32 index. */
const packed = { Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array };
const typeOf = (array: TypedArray) => (array instanceof Float32Array ? undefined : (array.constructor.name as keyof typeof packed));
type RigNode = {
  name: string;
  position: number[];
  rotation: number[];
  scale: number[];
  matrix: number[];
  auto: boolean;
  worldAuto: boolean;
  children: RigNode[];
};
type Header = {
  gripReach?: number;
  rig?: RigNode;
  version: number;
  arrays: ArraySpec[];
  clip: Omit<PreparedCivilian['clip'], 'matrices' | 'binds'>;
  /** The figure went through `fitFigure`: its poses and surface are final. */
  fitted?: true;
  marked?: boolean;
  cupHands?: PreparedCivilian['cupHands'];
  shirt?: number[];
  doubleSided: boolean;
  strideScale: number;
  userData: Record<string, unknown>;
};
export { decompressCivilianBake } from '../../assets/bakeCompression';
/** What JSON has no word for, inside the measurements of a fitted figure. */
const plain = (_key: string, value: unknown) =>
  value instanceof Float32Array ? { float32: Array.from(value) } : value instanceof Vector4 ? { vector4: value.toArray() } : value;
const revive = (_key: string, value: unknown) => {
  const { float32, vector4 } = (value ?? {}) as { float32?: number[]; vector4?: number[] };
  return float32 ? Float32Array.from(float32) : vector4 ? new Vector4().fromArray(vector4) : value;
};
const aligned = (bytes: number) => Math.ceil(bytes / 4) * 4;
/** Lossless build output: a small JSON header followed by aligned Float32/Uint32 arrays. `compact` is for delivery only: it
 * rounds the poses (`packPoses`). */
export function encodeCivilianBake(baked: PreparedCivilian, compact = false): Uint8Array {
  if (!baked.clip.binds || !baked.geometry.hasAttribute('_skin')) throw new Error('Crowd delivery requires a v2 skinned figure');
  const arrays: { spec: ArraySpec; data?: TypedArray }[] = [];
  const shared = new Map<InterleavedBuffer, string>();
  for (const [name, a] of Object.entries(baked.geometry.attributes)) {
    if ('isInterleavedBufferAttribute' in a) {
      const previous = shared.get(a.data);
      shared.set(a.data, previous ?? name);
      if (!(a.data.array instanceof Float32Array)) throw Error(`Unsupported baked attribute ${name}`);
      arrays.push({
        spec: {
          name,
          size: a.itemSize,
          length: previous ? 0 : a.data.array.length,
          normalized: a.normalized,
          stride: a.data.stride,
          offset: a.offset,
          shared: previous,
        },
        data: previous ? undefined : a.data.array,
      });
    } else {
      if (!(a instanceof BufferAttribute)) throw new Error(`Unsupported baked attribute ${name}`);
      arrays.push({ spec: { name, size: a.itemSize, length: a.array.length, normalized: a.normalized, type: typeOf(a.array) }, data: a.array });
    }
  }
  if (baked.gripTriangles) arrays.push({ spec: { name: 'grip', size: 3, length: baked.gripTriangles.length }, data: baked.gripTriangles });
  if (baked.geometry.index)
    arrays.push({
      spec: { name: 'index', size: 1, length: baked.geometry.index.array.length, uint: true },
      data: new Uint32Array(baked.geometry.index.array),
    });
  if (compact) {
    const { steps, bytes } = packPoses(baked.clip.matrices, baked.clip.parts.length);
    arrays.push({ spec: { name: 'poses', size: 16, length: bytes.length, type: 'Uint8Array', steps }, data: bytes });
  } else arrays.push({ spec: { name: 'poses', size: 16, length: baked.clip.matrices.length }, data: new Float32Array(baked.clip.matrices) });
  arrays.push({ spec: { name: 'binds', size: 16, length: baked.clip.binds.length }, data: new Float32Array(baked.clip.binds) });
  const { parts, frames, duration } = baked.clip,
    measured: Partial<PreparedCivilian['clip']> = baked.fitted ? { ...baked.clip, matrices: undefined, binds: undefined } : {};
  const header: Header = {
    gripReach: baked.gripReach,
    rig: baked.rig ? encodeRig(baked.rig, baked.clip.parts) : undefined,
    version: 1,
    arrays: arrays.map(a => a.spec),
    clip: { ...measured, parts, frames, duration },
    ...(baked.fitted ? { fitted: true, marked: baked.marked, cupHands: baked.cupHands } : {}),
    shirt: baked.shirtColor?.toArray(),
    doubleSided: baked.doubleSided,
    strideScale: baked.strideScale,
    userData: baked.geometry.userData,
  };
  const json = new TextEncoder().encode(JSON.stringify(header, compact ? short : plain)),
    start = 4 + Math.ceil(json.length / 4) * 4;
  const bytes = new Uint8Array(start + arrays.reduce((n, a) => n + aligned(a.data?.byteLength ?? 0), 0));
  new DataView(bytes.buffer).setUint32(0, json.length, true);
  bytes.set(json, 4);
  let offset = start;
  for (const { data } of arrays) {
    if (!data) continue;
    bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset);
    offset += aligned(data.byteLength);
  }
  return bytes;
}
export function decodeCivilianBake(bytes: ArrayBuffer): PreparedCivilian {
  const length = new DataView(bytes).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, length)), revive) as Header;
  if (header.version !== 1) throw new Error('Unknown civilian bake version');
  const geometry = new BufferGeometry();
  geometry.userData = header.userData;
  let offset = 4 + Math.ceil(length / 4) * 4,
    matrices: Float32Array | undefined,
    grip: Float32Array | undefined,
    binds: Float32Array | undefined;
  const buffers = new Map<string, InterleavedBuffer>();
  for (const spec of header.arrays) {
    if (spec.shared) {
      const buffer = buffers.get(spec.shared);
      if (!buffer) throw Error('Missing civilian vertex buffer');
      geometry.setAttribute(spec.name, new InterleavedBufferAttribute(buffer, spec.size, spec.offset!, spec.normalized));
      continue;
    }
    const data = new (spec.uint ? Uint32Array : spec.type ? packed[spec.type] : Float32Array)(bytes, offset, spec.length);
    offset += aligned(data.byteLength);
    if (spec.name === 'grip') grip = data as Float32Array;
    else if (spec.name === 'binds') binds = data as Float32Array;
    else if (spec.stride) {
      const buffer = new InterleavedBuffer(data as Float32Array, spec.stride);
      buffers.set(spec.name, buffer);
      geometry.setAttribute(spec.name, new InterleavedBufferAttribute(buffer, spec.size, spec.offset!, spec.normalized));
    } else if (spec.name === 'poses')
      matrices = spec.steps ? unpackPoses(data as Uint8Array, header.clip.parts.length, spec.steps) : (data as Float32Array);
    else if (spec.name === 'index') geometry.setIndex(new BufferAttribute(data, 1));
    else geometry.setAttribute(spec.name, new BufferAttribute(data, spec.size, spec.normalized));
  }
  if (!matrices || offset !== bytes.byteLength || matrices.length !== header.clip.parts.length * header.clip.frames * 16)
    throw new Error('Incomplete civilian bake');
  if (!binds || binds.length !== header.clip.parts.length * 16 || !geometry.hasAttribute('_skin'))
    throw Error('Incomplete skinned crowd delivery');
  return {
    gripTriangles: grip,
    gripReach: header.gripReach,
    rig: header.rig ? decodeRig(header.rig) : undefined,
    geometry,
    clip: { ...header.clip, matrices, binds },
    shirtColor: header.shirt ? new Color().fromArray(header.shirt) : undefined,
    doubleSided: header.doubleSided,
    strideScale: header.strideScale,
    ...(header.fitted ? { fitted: true, marked: header.marked, cupHands: header.cupHands } : {}),
  };
}
function encodeRig(root: Group, parts: string[]): RigNode {
  const required = new Set<Object3D>([root]);
  for (const name of parts)
    for (let node = root.getObjectByName(name); node; node = node.parent ?? undefined) {
      required.add(node);
      if (node === root) break;
    }
  const visit = (node: Object3D): RigNode => ({
    name: node.name,
    position: node.position.toArray(),
    rotation: node.quaternion.toArray(),
    scale: node.scale.toArray(),
    matrix: node.matrix.toArray(),
    auto: node.matrixAutoUpdate,
    worldAuto: node.matrixWorldAutoUpdate,
    children: node.children.filter(c => required.has(c)).map(visit),
  });
  return visit(root);
}
function decodeRig(tree: RigNode): Group {
  const visit = (node: RigNode): Group => {
    const group = new Group();
    group.name = node.name;
    group.position.fromArray(node.position);
    group.quaternion.fromArray(node.rotation);
    group.scale.fromArray(node.scale);
    group.matrix.fromArray(node.matrix);
    group.matrixAutoUpdate = node.auto;
    group.matrixWorldAutoUpdate = node.worldAuto;
    if (node.children.length) group.add(...node.children.map(visit));
    return group;
  };
  const root = visit(tree);
  root.updateMatrixWorld(true);
  return root;
}

/** The same for a shipped figure: its contact outlines and joints to a micrometre. The pose steps (about 3e-5) multiply
 * 16-bit numbers, so rounding them would stretch every joint by up to 1.6 %. */
function short(key: string, value: unknown): unknown {
  const kept = plain(key, value);
  return typeof kept === 'number' && key !== 'turn' && key !== 'move' ? Math.round(kept * 1e6) / 1e6 : kept;
}
