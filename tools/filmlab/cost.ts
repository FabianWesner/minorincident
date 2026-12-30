// Cost test: N skinned copies of a near figure and one heroine in the game's camera, drawn as fast as the GPU takes them.
import { Bone, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, Skeleton, SkinnedMesh, Vector3, type Material, type MeshStandardMaterial, type PerspectiveCamera, type Texture, type WebGPURenderer } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Figure } from './figure';
import { classed, classOf, crowdMaterial, type Shared } from './surfaces';

/** White, iris and pupil by vertex; a finished figure has them in its picture. */
const eyes = (o: BufferAttribute, n: number) =>
  Float32Array.from({ length: n * 3 }, (_, k) => {
    const i = Math.floor(k / 3), r = Math.hypot(o.getX(i), o.getY(i)) / Math.hypot(o.getX(i), o.getY(i), o.getZ(i));
    return (o.getZ(i) < 0 || r > 0.5 ? [0.8, 0.77, 0.74] : r > 0.24 ? [0.2, 0.07, 0.02] : [0.01, 0.01, 0.01])[k % 3];
  });
type Fused = { geometry: BufferGeometry; map?: Texture };
/** One mesh and one draw per picture: colour and class of every part move into vertex attributes. */
export function fuse(f: Figure): Fused[] {
  const pictures = new Map<Texture | undefined, BufferGeometry[]>();
  for (const m of f.meshes) {
    if (!m.visible) continue;
    const g = new BufferGeometry(), from = m.geometry, n = from.attributes.position.count, old = (m.userData.original ?? m.material) as MeshStandardMaterial;
    const kind = (m.userData.kind as string) ?? classOf(old.name), rest = m.userData.rest as Float32Array;
    g.setAttribute('position', new BufferAttribute(rest.slice(), 3));
    const normal = from.attributes.normal, out = new Float32Array(n * 3), v = new Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(normal, i).transformDirection(m.matrixWorld).toArray(out, i * 3);
    g.setAttribute('normal', new BufferAttribute(out, 3));
    g.setAttribute('uv', from.attributes.uv ? new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => from.attributes.uv.getComponent(i >> 1, i & 1)), 2) : new BufferAttribute(new Float32Array(n * 2), 2));
    const c = old.color ?? new Color(1, 1, 1);
    if (from.attributes._surface) g.setAttribute('_surface', from.attributes._surface);
    classed(g, kind);
    g.deleteAttribute('_surface');
    const paint = from.attributes.color, eye = kind === 'eye' && from.attributes._eye;
    g.setAttribute('color', new BufferAttribute(eye ? eyes(eye as BufferAttribute, n) : Float32Array.from({ length: n * 3 }, (_, i) => c.toArray()[i % 3] * (paint ? paint.getComponent(Math.floor(i / 3), i % 3) : 1)), 3));
    g.setIndex(Array.from(from.index!.array));
    const map = old.map ?? f.albedo;
    pictures.set(map, [...(pictures.get(map) ?? []), g]);
  }
  // Parts without a picture go with the first one and read its corner; white would need a texel of its own.
  return [...pictures].map(([map, parts]) => ({ geometry: mergeGeometries(parts), map }));
}
/** Four weights to a 45-joint column: the vertex work of a real figure, without needing a rig in the test model. */
function rig(g: BufferGeometry, height: number) {
  const n = g.attributes.position.count, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const b = Math.min(41, Math.max(0, Math.floor((g.attributes.position.getY(i) / height) * 42)));
    for (let k = 0; k < 4; k++) {
      index[i * 4 + k] = b + k;
      weight[i * 4 + k] = 0.25;
    }
  }
  g.setAttribute('skinIndex', new BufferAttribute(index, 4));
  g.setAttribute('skinWeight', new BufferAttribute(weight, 4));
}
export function crowd(f: Figure, n: number, material: (m: Mesh, map?: Texture) => Material, one?: Fused[]) {
  const root = new Group();
  const sources = one ? one.map(o => ({ geometry: o.geometry, material: material(f.meshes[0], o.map), order: 0 })) : f.meshes.filter(m => m.visible).map(m => {
    const geometry = m.geometry.clone();
    if (!(m as SkinnedMesh).isSkinnedMesh) geometry.applyMatrix4(m.matrixWorld);
    return { geometry, material: material(m), order: m.renderOrder };
  });
  for (const s of sources) if (!s.geometry.attributes.skinIndex || one) rig(s.geometry, f.height);
  const columns = Math.ceil(Math.sqrt(n * 1.6));
  for (let i = 0; i < n; i++) {
    const bones = Array.from({ length: 45 }, () => new Bone()), figure = new Group();
    figure.add(...bones);
    const x = (i % columns) - (columns - 1) / 2, z = Math.floor(i / columns) - (Math.ceil(n / columns) - 1) / 2;
    // Across and along the view of the game's camera.
    figure.position.set((x * 0.95 + z * 1.15) * 0.92, 0, (-x * 0.95 + z * 1.15) * 0.92);
    figure.rotation.y = i * 2.4;
    figure.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones, bones.map(b => b.matrixWorld.clone().invert().multiply(figure.matrixWorld)));
    for (const s of sources) {
      const m = new SkinnedMesh(s.geometry, s.material);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.renderOrder = s.order;
      figure.add(m);
      m.bind(skeleton, new Matrix4());
    }
    root.add(figure);
  }
  return { root, triangles: sources.reduce((a, s) => a + s.geometry.index!.count / 3, 0), draws: sources.length };
}
export const crowdCoat = (shared: Shared, map?: Texture) => crowdMaterial({ map, vertexColors: true }, shared);

/** Milliseconds per frame, submitted back to back and waited for: what the GPU and the driver need together. Median of batches. */
export async function measure(renderer: WebGPURenderer, camera: PerspectiveCamera, draw: () => void, seconds = 4) {
  const device = (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device!;
  void camera;
  const batch = async (frames: number) => {
    const t0 = performance.now();
    let cpu = 0;
    for (let i = 0; i < frames; i++) {
      const t = performance.now();
      draw();
      cpu += performance.now() - t;
    }
    await device.queue.onSubmittedWorkDone();
    return { total: (performance.now() - t0) / frames, cpu: cpu / frames };
  };
  for (let i = 0; i < 3; i++) await batch(4);
  const all: { total: number; cpu: number }[] = [], end = performance.now() + seconds * 1000;
  while (performance.now() < end) all.push(await batch(8));
  const mid = (k: 'total' | 'cpu') => +all.map(a => a[k]).sort((a, b) => a - b)[all.length >> 1].toFixed(2);
  const totals = all.map(a => a.total).sort((a, b) => a - b);
  return { ms: mid('total'), cpu: mid('cpu'), best: +totals[0].toFixed(2), worst: +totals.at(-1)!.toFixed(2), batches: all.length };
}

/** Bytes a figure takes on the GPU: its vertices once, its pictures with mip levels as three uploads them (RGBA8) and as block-compressed ones. */
export function memory(f: Figure) {
  const buffers = new Set<object>(), pictures = new Set<Texture>();
  let vertices = 0, morphs = 0;
  for (const m of f.meshes) {
    const g = m.geometry, all = [...Object.values(g.attributes), ...(g.index ? [g.index] : [])];
    for (const a of all) if (!buffers.has(a)) { buffers.add(a); vertices += (a as BufferAttribute).array.byteLength; }
    // Morphs live in a texture of four floats per vertex and attribute.
    for (const list of Object.values(g.morphAttributes)) for (const a of list!) morphs += a.count * 16;
    const old = (m.userData.original ?? m.material) as MeshStandardMaterial;
    for (const t of [old.map ?? f.albedo, old.normalMap, old.roughnessMap, old.metalnessMap, old.aoMap]) if (t) pictures.add(t);
  }
  let texels = 0;
  const images = new Set<unknown>();
  for (const t of pictures) {
    const i = t.image as { width: number; height: number };
    if (images.has(t.source)) continue;
    images.add(t.source);
    texels += (i.width * i.height * 4) / 3;
  }
  const mb = (n: number) => +(n / 1048576).toFixed(2);
  return { verticesMB: mb(vertices), morphsMB: mb(morphs), pictures: images.size, picturesRgbaMB: mb(texels * 4), picturesCompressedMB: mb(texels) };
}
