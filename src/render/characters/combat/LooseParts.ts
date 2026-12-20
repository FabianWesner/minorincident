import { type BufferGeometry, Group, type InstancedMesh, Matrix4, type MeshLambertNodeMaterial, Vector3, Vector4 } from 'three/webgpu';
import { maxDrawnParts, PartSurface } from './PartSurface';
import type { Wounds } from './Wounds';
import type { BodyState } from '../../../sim/body/bodyState';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LoosePart } from '../../../sim/combat/BodyDamage';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdClip } from '../../assets/crowd';
interface Piece {
  source: LoosePart;
  surface?: PartSurface;
  tint: Vector4;
  overlay: Vector4;
  body?: BodyState;
  matrix: Matrix4;
  distance: number;
  settled: boolean;
  floor: number;
  travel: number;
}
const p = new Vector3();
const maxVertices = 72000;

/** Retain cut records and instance nearby pieces by surface. Evaluate the original flight from absolute age on restore. */
export class LooseParts {
  private readonly pieces = new Map<number, Piece>();
  private readonly donors = new Map<number, Piece[]>();
  private readonly surfaces = new Map<string, PartSurface>();
  private readonly draw: Piece[] = [];
  readonly mesh = new Group();
  vertices = 0;
  constructor(private readonly world: SimWorld) {
    this.mesh.name = 'loose-parts';
  }
  clear() {
    this.donors.clear();
    for (const surface of this.surfaces.values()) surface.dispose();
    this.surfaces.clear();
    this.pieces.clear();
    this.draw.length = this.vertices = 0;
  }
  begin(full: boolean) {
    const records = this.world.systems.combat?.damage?.body?.parts;
    if (!full || !records?.length) {
      if (this.pieces.size) this.clear();
      return;
    }
    for (const [id, piece] of this.pieces)
      if (id < records[0].id) {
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
      const piece = {
        source: r,
        tint: new Vector4(),
        overlay: new Vector4(0, 0, 0, 0),
        matrix: new Matrix4(),
        distance: 0,
        settled: false,
        floor,
        travel,
      };
      this.pieces.set(r.id, piece);
      const list = this.donors.get(r.owner) ?? [];
      list.push(piece);
      this.donors.set(r.owner, list);
    }
  }
  /** Snapshot after the instance write, before the next actor can reuse this row. */
  donor(
    e: EntitySnapshot,
    clip: CrowdClip,
    mesh: InstancedMesh,
    index: number,
    geometry: BufferGeometry = mesh.geometry,
    material = mesh.material as MeshLambertNodeMaterial,
  ) {
    const list = this.donors.get(e.id);
    if (!list || !clip.binds || !geometry.hasAttribute('_skin')) return;
    for (const piece of list) {
      const key = geometry.uuid + ':' + material.uuid + ':' + piece.source.includes.join(',');
      let surface = this.surfaces.get(key);
      if (!surface) {
        surface = new PartSurface(clip, geometry, material, piece.source);
        this.surfaces.set(key, surface);
        this.mesh.add(surface.mesh);
      }
      if (!surface.vertices) continue;
      piece.surface = surface;
      const { _variant, _overlay } = mesh.geometry.attributes;
      piece.tint.set(_variant.getX(index), _variant.getY(index), _variant.getZ(index), _variant.getW(index));
      if (_overlay) piece.overlay.set(_overlay.getX(index), _overlay.getY(index), _overlay.getZ(index), 0);
      if (e.body) piece.body = { ...e.body, missing: [], wounds: e.body.wounds.filter(w => w.tick <= piece.source.tick) };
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
    const radius = piece.surface!.mesh.geometry.boundingBox!.max.length();
    const support = (x: number, z: number) => this.world.systems.districts?.supportBelow(x, z, r.y + 0.15) ?? 0;
    // Only query individual contacts where the piece can straddle a curb.
    const a = support(x - radius, z - radius),
      b = support(x + radius, z - radius);
    const c = support(x - radius, z + radius),
      d = support(x + radius, z + radius);
    const top = Math.max(ground, a, b, c, d);
    const flat = top === Math.min(ground, a, b, c, d);
    const vertices = piece.surface!.mesh.geometry.attributes.position;
    let height = y;
    for (let i = 0; i < vertices.count && height < top + radius; i++) {
      p.fromBufferAttribute(vertices, i).applyMatrix4(piece.matrix);
      if (height + p.y < top) height = Math.max(height, (flat ? ground : support(x + p.x, z + p.z)) - p.y);
    }
    piece.matrix.setPosition(x, height, z);
    piece.settled = turn >= 1;
  }
  finish(high: boolean, wounds: Wounds) {
    const player = this.world.entities.get(1)?.transform;
    if (!player || !this.pieces.size) return;
    this.draw.length = 0;
    for (const piece of this.pieces.values()) {
      if (!piece.surface) continue;
      const r = piece.source;
      piece.distance = (player.x - r.x) ** 2 + (player.z - r.z) ** 2;
      if (piece.distance < 36 ** 2) this.draw.push(piece);
    }
    this.draw.sort((a, b) => a.distance - b.distance);
    this.draw.length = Math.min(this.draw.length, high ? maxDrawnParts : 16);
    for (const { mesh } of this.surfaces.values()) {
      mesh.count = 0;
      mesh.visible = false;
    }
    let active = high ? 8 : 2;
    this.vertices = 0;
    for (const piece of this.draw) {
      const surface = piece.surface!;
      if (this.vertices + surface.vertices > maxVertices) continue;
      if (!piece.settled) this.fall(piece, active-- > 0 ? Math.max(0, this.world.tick - piece.source.tick) / 60 : Infinity);
      surface.add(piece.matrix, piece.tint, piece.overlay);
      this.vertices += surface.vertices;
      if (piece.body) wounds.fragment(piece.body, piece.source, surface, piece.matrix);
    }
  }
  dispose() {
    this.clear();
  }
}
const roll = new Matrix4();
