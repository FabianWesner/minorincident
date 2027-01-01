import { cutMesh, cutGeometry } from './district/damageSource';
import { DamageCutaway, damageMaterial } from './district/DamageCutaway';
import {
  BufferAttribute,
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Group,
  Mesh,
  Object3D,
  Matrix4,
  CircleGeometry,
  MeshBasicNodeMaterial,
  Vector3,
  DoubleSide,
} from 'three/webgpu';
import type { Destruction, DestructionObject } from '../sim/destruction/Destruction';
import type { Fracture } from '../sim/destruction/FacadeDamage';
import type { Aabb } from '../content/districts/types';
import { InstancedGroup } from './InstancedGroup';

type Vertex = number[];
interface Slice {
  geometry: BufferGeometry;
  triangles: { part: number; material: number }[];
  indices: number[];
}
/** Split a polygon at one plane, preserving every vertex attribute (UV, palette, normals, etc.). */
function plane(poly: Vertex[], axis: number, value: number, keepAbove: boolean): [Vertex[], Vertex[]] {
  const inside: Vertex[] = [],
    outside: Vertex[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      da = (a[axis] - value) * (keepAbove ? 1 : -1),
      db = (b[axis] - value) * (keepAbove ? 1 : -1);
    (da >= 0 ? inside : outside).push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db),
        v = a.map((n, j) => n + (b[j] - n) * t);
      inside.push(v);
      outside.push(v);
    }
  }
  return [inside, outside];
}
function cut(poly: Vertex[], box: Aabb): { inside: Vertex[]; outside: Vertex[][] } {
  let contained = true;
  for (let axis = 0; axis < 3; axis++) {
    let lo = Infinity,
      hi = -Infinity;
    for (const vertex of poly) {
      lo = Math.min(lo, vertex[axis]);
      hi = Math.max(hi, vertex[axis]);
    }
    if (hi < box.min[axis] || lo > box.max[axis]) return { inside: [], outside: [poly] };
    contained &&= lo >= box.min[axis] && hi <= box.max[axis];
  }
  if (contained) return { inside: poly, outside: [] };
  let inside = poly;
  const outside: Vertex[][] = [];
  for (let axis = 0; axis < 3 && inside.length >= 3; axis++)
    for (const side of ['min', 'max'] as const) {
      const [a, b] = plane(inside, axis, box[side][axis], side === 'min');
      inside = a;
      if (b.length >= 3) outside.push(b);
    }
  return { inside, outside };
}
type SlicePart = { bounds: Aabb; recess?: Pick<Fracture, 'normal' | 'at'> };

/** A surface chip has no new outer material. Divide the struck triangles at
 * the impact, with zero displacement around the perimeter and a shallow
 * inset in the middle. Identical edge vertices stay welded across UV seams. */
function chip(poly: Vertex[], { at, normal }: NonNullable<SlicePart['recess']>, bounds: Aabb): Vertex[][] {
  const axis = normal[0] ? 0 : 2,
    across = 2 - axis;
  const sections = plane(poly, across, at[across], true).flatMap(side => plane(side, 1, at[1], true));
  return sections
    .filter(s => s.length >= 3)
    .map(s =>
      s.map(vertex => {
        const v = vertex.slice();
        const u = (v[across] - at[across]) / (bounds.max[across] - at[across]);
        const y = (v[1] - at[1]) / (bounds.max[1] - at[1]);
        const depth = Math.max(
          0,
          Math.min(1 - Math.hypot(u, y), (v[1] - bounds.min[1]) * 10, (v[axis] - bounds.min[axis]) * 10, (bounds.max[axis] - v[axis]) * 10),
        );
        v[axis] -= normal[axis] * depth * 0.036;
        return v;
      }),
    );
}

/** First damage only. Later changes rewrite a bounded index list; intact neighbours keep their shared batch. */
export function split(source: BufferGeometry, parts: SlicePart[], remove = false): Slice {
  const names = ['position', ...Object.keys(source.attributes).filter(n => n !== 'position')];
  const attributes = names.map(name => source.getAttribute(name)),
    sizes = attributes.map(a => a.itemSize),
    stride = sizes.reduce((a, b) => a + b, 0);
  const triangles: Slice['triangles'] = [],
    indices: number[] = [],
    values: number[] = [];
  const index = source.index,
    count = index?.count ?? attributes[0].count;
  const geometry = new BufferGeometry();
  const emit = (poly: Vertex[], part: number, material: number) => {
    if (remove && part >= 0) return;
    for (let i = 1; i + 1 < poly.length; i++) {
      if (!remove) triangles.push({ part, material });
      else if (source.groups.length) {
        const last = geometry.groups.at(-1);
        if (last?.materialIndex === material) last.count += 3;
        else geometry.addGroup(indices.length, 3, material);
      }
      for (const v of [poly[0], poly[i], poly[i + 1]]) {
        indices.push(values.length / stride);
        for (let c = 0; c < stride; c++) values.push(v[c]);
      }
    }
  };
  const { start, count: length } = source.drawRange;
  for (let i = start; i + 2 < Math.min(count, start + length); i += 3) {
    const poly: Vertex[] = [];
    for (let j = 0; j < 3; j++) {
      const vi = index?.getX(i + j) ?? i + j;
      const v: Vertex = [];
      for (const a of attributes) for (let c = 0; c < a.itemSize; c++) v.push(a.getComponent(vi, c));
      poly.push(v);
    }
    const material = source.groups.find(g => i >= g.start && i < g.start + g.count)?.materialIndex ?? 0;
    // Foundations/floors remain walkable supports, even after the roof and facade are gone.
    let remaining = [poly];
    const foundation = cut(poly, { min: [-1e4, -1e4, -1e4], max: [1e4, remove ? 0.16 : 0.45, 1e4] });
    if (foundation.inside.length >= 3) emit(foundation.inside, -1, material);
    remaining = foundation.outside;
    for (const [part, def] of parts.entries()) {
      const next: Vertex[][] = [];
      for (const polygon of remaining) {
        const r = cut(polygon, def.bounds);
        if (r.inside.length >= 3) {
          if (def.recess) {
            for (const piece of chip(r.inside, def.recess, def.bounds)) emit(piece, -1, material);
          } else emit(r.inside, part, material);
        }
        next.push(...r.outside);
      }
      remaining = next;
      if (!remaining.length) break;
    }
    for (const polygon of remaining) emit(polygon, -1, material);
  }
  if (remove) {
    // Match the intact batch's vertex buffers. A new interleave pattern forces WebGPU
    // to compile a pipeline on the first hit, even when every shader is resident.
    const packed = new Map<InterleavedBuffer, InterleavedBuffer>();
    let offset = 0;
    for (const [a, input] of attributes.entries()) {
      const width = input.itemSize;
      let output: BufferAttribute | InterleavedBufferAttribute;
      if (input instanceof InterleavedBufferAttribute) {
        let data = packed.get(input.data);
        if (!data) {
          data = new InterleavedBuffer(new Float32Array(indices.length * input.data.stride), input.data.stride);
          packed.set(input.data, data);
        }
        output = new InterleavedBufferAttribute(data, width, input.offset);
      } else output = new BufferAttribute(new Float32Array(indices.length * width), width);
      for (let v = 0; v < indices.length; v++) for (let c = 0; c < width; c++) output.setComponent(v, c, values[v * stride + offset + c]);
      geometry.setAttribute(names[a], output);
      offset += width;
    }
  } else {
    let offset = 0;
    const buffer = new InterleavedBuffer(new Float32Array(values), stride);
    for (let a = 0; a < names.length; a++) {
      geometry.setAttribute(names[a], new InterleavedBufferAttribute(buffer, sizes[a], offset));
      offset += sizes[a];
    }
  }
  geometry.userData = { ...source.userData };
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, triangles, indices };
}
interface Extracted {
  source: Object3D;
  object: DestructionObject;
  root: Group;
  ref: Object3D;
  batch: InstancedGroup;
  slices: Slice[];
  marks: Mesh[];
  markGeometry: CircleGeometry;
  placement?: Object3D;
  cutaway: DamageCutaway;
  revision: number;
  state: DestructionObject['state'];
  wreck?: InstancedGroup;
}
export class DestructionView extends Group {
  private readonly entries = new Map<string, Extracted>();
  private readonly markMaterial = damageMaterial(
    new MeshBasicNodeMaterial({
      color: '#171512',
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  private readonly normal = new Vector3();
  /** The prototype remains cache-owned. All split buffers and mark meshes belong to this view. */
  extract(object: DestructionObject, source: Object3D, wreckPrototype?: Group): void {
    const current = this.entries.get(object.id);
    if (current?.source === source && !!current.wreck === !!wreckPrototype) return;
    if (current) this.release(current);
    const prototype = source instanceof InstancedGroup ? source.sourceModel : source;
    const root = new Group(),
      model = new Group(),
      slices: Slice[] = [],
      inverse = new Matrix4();
    prototype.updateWorldMatrix(true, true);
    inverse.copy(prototype.matrixWorld).invert();
    prototype.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (let parent: Object3D | null = node; parent; parent = parent.parent) if (!parent.visible) return;
      const local = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
      const geometry = cutGeometry(node, local);
      const slice = split(geometry, object.parts);
      geometry.dispose();
      slices.push(slice);
      model.add(
        cutMesh(node, slice.geometry, local, source instanceof InstancedGroup ? source.children[model.children.length] : undefined),
      );
    });
    const ref = new Object3D(),
      batch = new InstancedGroup(model, [ref], 1);
    batch.name = `inst:${object.placement.assetId}`;
    ref.userData.placementId = object.id;
    root.add(batch);
    this.add(root);
    const wreck = wreckPrototype ? new InstancedGroup(wreckPrototype, [new Object3D()], 1) : undefined;
    if (wreck) {
      wreck.name = batch.name;
      wreck.references[0].userData.placementId = object.id;
      wreck.visible = false;
      root.add(wreck);
    }
    const markGeometry = new CircleGeometry(1, 8);
    const cutaway = new DamageCutaway(markGeometry, wreck ? [batch, wreck] : [batch]);
    this.entries.set(object.id, {
      source,
      markGeometry,
      cutaway,
      object,
      root,
      ref,
      batch,
      slices,
      marks: [],
      revision: -1,
      state: object.state,
      wreck,
    });
  }
  bind(id: string, placement: Object3D): void {
    const entry = this.entries.get(id);
    if (!entry || entry.placement === placement) return;
    entry.placement = placement;
    const { lightBase, doorYaw, doorAxis, doorHeight, doorShift } = placement.userData;
    Object.assign(entry.ref.userData, { lightBase, doorYaw, doorAxis, doorHeight, doorShift });
  }
  updateCutaway(): void {
    for (const e of this.entries.values()) {
      if (e.revision < 0 || !e.placement) continue;
      e.root.visible = !e.placement.userData.interiorHidden;
      e.cutaway.update(e.placement);
    }
  }
  has(id: string): boolean {
    return this.entries.has(id);
  }
  update(destruction: Destruction): void {
    for (const e of this.entries.values()) {
      const o = destruction.objects.find(o => o.id === e.object.id);
      if (!o) {
        e.revision = -1;
        e.root.visible = false;
        continue;
      }
      e.object = o;
      const pose = destruction.pose(o),
        s = o.state;
      if (e.state !== s) {
        e.state = s;
        e.revision = -1;
      }
      e.root.visible = o.present && s.revision > 0;
      if (!e.root.visible) {
        e.revision = -1;
        continue;
      }
      e.root.position.fromArray(pose.p);
      e.root.quaternion.fromArray(pose.q);
      // At rest the cut and the burned car lie as the whole one was drawn: on its wheels, half on a kerb.
      if (e.placement?.userData.seated && !e.placement.userData.propContactDirty) {
        e.root.position.y = e.placement.position.y;
        e.root.quaternion.copy(e.placement.quaternion);
      }
      e.root.scale.fromArray(o.placement.scale);
      e.batch.visible = !s.exploded || !e.wreck;
      if (e.wreck) e.wreck.visible = s.exploded;
      if (e.revision === s.revision) continue;
      e.revision = s.revision;
      // Instance wrappers borrow the vertex arrays but own their index wrapper: update both on damage.
      for (const [i, slice] of e.slices.entries()) {
        const live: number[] = [];
        slice.geometry.clearGroups();
        let groupStart = 0,
          material = -1;
        for (const [tri, t] of slice.triangles.entries()) {
          if (t.part >= 0 && s.hp[t.part] <= 0) continue;
          if (t.material !== material) {
            if (live.length > groupStart) slice.geometry.addGroup(groupStart, live.length - groupStart, material);
            groupStart = live.length;
            material = t.material;
          }
          live.push(...slice.indices.slice(tri * 3, tri * 3 + 3));
        }
        if (live.length > groupStart) slice.geometry.addGroup(groupStart, live.length - groupStart, material);
        slice.geometry.setIndex(live);
        const mesh = e.batch.children[i] as Mesh;
        mesh.geometry.setIndex(slice.geometry.index);
        mesh.geometry.groups = slice.geometry.groups;
      }
      e.ref.userData.tint = s.fireClock > 0 ? '#665449' : (e.placement?.userData.tint ?? o.placement.tint);
      e.batch.update();
      for (let i = 0; i < 8; i++) {
        const mark = s.marks[i];
        let mesh = e.marks[i];
        if (!mark) {
          if (mesh) mesh.visible = false;
          continue;
        }
        if (!mesh) {
          mesh = new Mesh(e.markGeometry, this.markMaterial);
          e.marks.push(mesh);
          e.root.add(mesh);
        }
        mesh.visible = s.hp[mark.part] > 0;
        mesh.position.fromArray(mark.at).addScaledVector(this.normal.fromArray(mark.normal), 0.015);
        mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), this.normal);
        mesh.scale.setScalar(mark.kind === 'scorch' ? 0.32 : mark.kind === 'chip' ? 0.09 : 0.045);
      }
    }
  }
  private release(e: Extracted): void {
    this.remove(e.root);
    e.markGeometry.dispose();
    e.batch.dispose();
    e.wreck?.dispose();
    for (const s of e.slices) s.geometry.dispose();
  }
  dispose(): void {
    for (const e of this.entries.values()) this.release(e);
    this.entries.clear();
    this.markMaterial.dispose();
    this.clear();
  }
}
