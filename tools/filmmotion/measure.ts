// A figure's joints and skin from its GLB, in node, without three.js: enough for the tests and the quick pictures.
import { readFileSync } from 'node:fs';
import { isLoad } from './core/carried';
import { buildSkeleton, type Skeleton } from './core/skeleton';

type Mesh = { position: Float32Array; index: Uint32Array; joint: Uint16Array; weight: Float32Array; material: string; name: string };
export type Glb = { joints: string[]; parents: number[]; bind: number[][]; meshes: Mesh[] };
const width: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4, 5120: 1, 5122: 2 }, count: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function readGlb(file: string): Glb {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n);
  const read = (i: number) => {
    const a = j.accessors[i], view = j.bufferViews[a.bufferView], c = count[a.type], w = width[a.componentType], stride = view.byteStride ?? c * w, start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float64Array(a.count * c);
    for (let k = 0; k < a.count; k++)
      for (let q = 0; q < c; q++) {
        const at = start + k * stride + q * w, t = a.componentType;
        const v = t === 5126 ? bin.readFloatLE(at) : t === 5125 ? bin.readUInt32LE(at) : t === 5123 ? bin.readUInt16LE(at) : t === 5122 ? bin.readInt16LE(at) : t === 5120 ? bin.readInt8(at) : bin[at];
        out[k * c + q] = a.normalized ? v / (t === 5121 ? 255 : t === 5123 ? 65535 : t === 5122 ? 32767 : 127) : v;
      }
    return out;
  };
  const up: number[] = [];
  j.nodes.forEach((o: { children?: number[] }, i: number) => o.children?.forEach(c => (up[c] = i)));
  const place = (i: number): number[] => {
    const t = j.nodes[i].translation ?? [0, 0, 0];
    return up[i] === undefined ? t : place(up[i]).map((v, k) => v + t[k]);
  };
  const skin = j.skins[0].joints as number[], names = skin.map(i => j.nodes[i].name as string);
  const meshes: Mesh[] = [];
  for (const node of j.nodes) {
    if (node.mesh === undefined) continue;
    const own = j.skins[node.skin ?? 0].joints.map((i: number) => skin.indexOf(i));
    for (const p of j.meshes[node.mesh].primitives) {
      if (p.attributes.JOINTS_0 === undefined) continue;
      meshes.push({
        name: j.meshes[node.mesh].name, material: j.materials?.[p.material]?.name ?? '', position: new Float32Array(read(p.attributes.POSITION)), index: new Uint32Array(read(p.indices)),
        joint: Uint16Array.from(read(p.attributes.JOINTS_0), v => own[v]), weight: new Float32Array(read(p.attributes.WEIGHTS_0)),
      });
    }
  }
  return { joints: names, parents: skin.map(i => skin.indexOf(up[i])), bind: skin.map(place), meshes };
}
export function skeletonOf(g: Glb, kg: number): Skeleton {
  const position: number[] = [], index: number[] = [], weight: number[] = [];
  for (const m of g.meshes) if (!isLoad(m.name)) { position.push(...m.position); index.push(...m.joint); weight.push(...m.weight); }
  return buildSkeleton(g.joints, g.parents, g.bind, { position, index, weight }, kg);
}
