import { BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LoosePart } from '../../../sim/combat/BodyDamage';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdClip } from '../../assets/crowd';
import { posedGeometry } from '../posedGeometry';
import { removedJoints } from './ChangedBody';

interface Piece {
  source: LoosePart;
  mesh?: BufferGeometry;
  matrix: Matrix4;
  distance: number;
  settled: boolean;
  floor: number;
  travel: number;
}
const p = new Vector3(),
  color = new Color();
const maxVertices = 72000;

/** Retain cut records, not an Object3D per limb. Copy the donor's posed triangles once and
 * stream nearby pieces as one vertex-colour draw. Evaluate flight from absolute age on restore. */
export class LooseParts {
  private readonly pieces = new Map<number, Piece>();
  private readonly donors = new Map<number, Piece[]>();
  private readonly positions = new BufferAttribute(new Float32Array(maxVertices * 3), 3);
  private readonly colors = new BufferAttribute(new Float32Array(maxVertices * 3), 3);
  private readonly draw: Piece[] = [];
  readonly mesh = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial({ vertexColors: true, side: DoubleSide }));
  private previous = '';
  constructor(private readonly world: SimWorld) {
    this.mesh.name = 'loose-parts';
    this.mesh.geometry.setAttribute('position', this.positions);
    this.mesh.geometry.setAttribute('color', this.colors);
    this.mesh.geometry.setDrawRange(0, 0);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  clear() {
    this.donors.clear();
    for (const piece of this.pieces.values()) piece.mesh?.dispose();
    this.pieces.clear();
    this.previous = '';
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
  }
  begin(full: boolean) {
    const records = this.world.systems.combat?.damage?.body?.parts;
    if (!full || !records?.length) {
      if (this.pieces.size) this.clear();
      return;
    }
    for (const [id, piece] of this.pieces)
      if (id < records[0].id) {
        piece.mesh?.dispose();
        this.pieces.delete(id);
        const pending = this.donors.get(piece.source.owner);
        if (pending)
          this.donors.set(
            piece.source.owner,
            pending.filter(item => item !== piece),
          );
      }
    for (let i = records.length - 1; i >= 0; i--) {
      const r = records[i];
      if (this.pieces.has(r.id)) break;
      const speed = Math.hypot(r.vx, r.vz) || 1;
      const range = speed * 2;
      const distance = this.world.systems.combat?.query.clearDistance(r, { x: r.vx / speed, z: r.vz / speed }, range) ?? range;
      const travel = Math.max(0, distance - 0.1) / speed;
      const floor = this.support(r, 0);
      const piece = { source: r, matrix: new Matrix4(), distance: 0, settled: false, floor, travel };
      this.pieces.set(r.id, piece);
      const list = this.donors.get(r.owner) ?? [];
      list.push(piece);
      this.donors.set(r.owner, list);
    }
  }
  donor(e: EntitySnapshot, geometry: BufferGeometry, clip: CrowdClip) {
    const list = this.donors.get(e.id);
    if (!list || !clip.binds || !geometry.hasAttribute('_skin')) return;
    for (const piece of list) {
      const names = new Set<string>(piece.source.includes);
      for (const root of piece.source.includes) if (root.startsWith('shin')) for (const child of removedJoints([root])) names.add(child);
      const hidden = clip.parts.filter(name => !names.has(name));
      const shape = posedGeometry(geometry, clip, 0, hidden, false, true);
      if (!shape.attributes.position.count) {
        shape.dispose();
        continue;
      }
      shape.center();
      const colors = shape.getAttribute('color');
      const cloth = color.set(e.appearance?.tint ?? '#776258');
      const tags = shape.getAttribute('_parts');
      for (let i = 0; i < colors.count; i++) {
        const c = tags.getY(i) > 0 ? cloth : null;
        const shade = 0.68 + 0.24 * shape.attributes.normal.getY(i);
        colors.setXYZ(i, (c?.r ?? colors.getX(i)) * shade, (c?.g ?? colors.getY(i)) * shade, (c?.b ?? colors.getZ(i)) * shade);
      }
      piece.mesh = shape;
    }
    this.donors.delete(e.id);
  }
  private support(r: LoosePart, t: number) {
    return this.world.systems.districts?.supportBelow(r.x + r.vx * t, r.z + r.vz * t, r.y + 0.15) ?? 0;
  }
  private fall(piece: Piece, age: number) {
    const r = piece.source;
    const time = (floor: number) => (r.vy + Math.sqrt(r.vy ** 2 + 19.62 * Math.max(0, r.y - floor))) / 9.81;
    const floor = this.support(r, Math.min(piece.travel, time(piece.floor)));
    const impact = time(floor);
    const bounce = Math.max(0, age - impact);
    const t = Math.min(piece.travel, Math.min(age, impact) + Math.min(bounce, 0.28) * 0.22);
    const ground = this.support(r, t);
    const y = age < impact ? r.y + r.vy * age - 4.905 * age * age : ground + Math.max(0, bounce * (1.37 - 4.905 * bounce));
    const turn = Math.min(1, age / (impact + 0.28));
    piece.matrix.makeRotationY(r.yaw + 4.6 * turn).multiply(roll.makeRotationZ(2.5 * Math.PI * turn));
    // The local X extent only describes the final, horizontal pose. During
    // the bounce either end of the rolling limb can be the lowest point.
    const x = r.x + r.vx * t,
      z = r.z + r.vz * t;
    const radius = piece.mesh!.boundingBox!.max.length();
    const support = (x: number, z: number) => this.world.systems.districts?.supportBelow(x, z, r.y + 0.15) ?? 0;
    // Only query individual contacts where the piece can straddle a curb.
    const a = support(x - radius, z - radius),
      b = support(x + radius, z - radius);
    const c = support(x - radius, z + radius),
      d = support(x + radius, z + radius);
    const top = Math.max(ground, a, b, c, d);
    const flat = top === Math.min(ground, a, b, c, d);
    const vertices = piece.mesh!.attributes.position;
    let height = y;
    for (let i = 0; i < vertices.count && height < top + radius; i++) {
      p.fromBufferAttribute(vertices, i).applyMatrix4(piece.matrix);
      if (height + p.y < top) height = Math.max(height, (flat ? ground : support(x + p.x, z + p.z)) - p.y);
    }
    piece.matrix.setPosition(x, height, z);
    piece.settled = turn >= 1;
  }
  finish(high: boolean) {
    const player = this.world.entities.get(1)?.transform;
    if (!player || !this.pieces.size) return;
    this.draw.length = 0;
    for (const piece of this.pieces.values()) {
      if (!piece.mesh) continue;
      const r = piece.source;
      piece.distance = (player.x - r.x) ** 2 + (player.z - r.z) ** 2;
      if (piece.distance < 36 ** 2) this.draw.push(piece);
    }
    this.draw.sort((a, b) => a.distance - b.distance);
    this.draw.length = Math.min(this.draw.length, high ? 64 : 16);
    // Stable order keeps the settled vertex buffer intact as the camera moves between nearby bodies.
    this.draw.sort((a, b) => a.source.id - b.source.id);
    let active = high ? 8 : 2;
    let moving = false;
    for (const piece of this.draw)
      if (!piece.settled) {
        this.fall(piece, active-- > 0 ? Math.max(0, this.world.tick - piece.source.tick) / 60 : Infinity);
        moving = true;
      }
    const key = this.draw.map(v => v.source.id).join(',');
    if (!moving && key === this.previous) return;
    this.previous = key;
    let count = 0;
    for (const piece of this.draw) {
      const { index, attributes } = piece.mesh!;
      const n = index?.count ?? attributes.position.count;
      if (n + count > maxVertices) continue;
      for (let j = 0; j < n; j++) {
        const i = index ? index.getX(j) : j;
        p.fromBufferAttribute(attributes.position, i).applyMatrix4(piece.matrix);
        this.positions.setXYZ(count, p.x, p.y, p.z);
        this.colors.setXYZ(count++, attributes.color.getX(i), attributes.color.getY(i), attributes.color.getZ(i));
      }
    }
    this.mesh.visible = count > 0;
    this.mesh.geometry.setDrawRange(0, count);
    for (const a of [this.positions, this.colors]) {
      a.clearUpdateRanges();
      if (count) a.addUpdateRange(0, count * 3);
      a.needsUpdate = true;
    }
  }
  dispose() {
    this.clear();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
const roll = new Matrix4();
