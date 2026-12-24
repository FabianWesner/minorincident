import { type BufferGeometry, Group, type InstancedMesh, Matrix4, type MeshLambertNodeMaterial, Vector3, Vector4 } from 'three/webgpu';
import { PartMotion, type MovablePart } from './PartMotion';
import { maxDrawnParts, PartSurface } from './PartSurface';
import { fadingLight } from '../emotion/infected';
import type { Wounds } from './Wounds';
import type { BodyState } from '../../../sim/body/bodyState';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LoosePart } from '../../../sim/combat/BodyDamage';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdClip } from '../../assets/crowd';

interface Piece extends MovablePart {
  surface?: PartSurface;
  tint: Vector4;
  overlay: Vector4;
  body?: BodyState;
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
  readonly motion: PartMotion;
  constructor(private readonly world: SimWorld) {
    this.motion = new PartMotion(world);
    this.mesh.name = 'loose-parts';
  }
  clear() {
    this.motion.clear();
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
      // Above 2 the overlay names the cuts of the body, which paint raw flesh where a joint folded away. The piece is whole.
      if (_overlay) piece.overlay.set(_overlay.getX(index), _overlay.getY(index), Math.min(2, _overlay.getZ(index)), 0);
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
    const fit = piece.surface!.clip.neckCut;
    if (fit) piece.matrix.scale(p.setScalar(fit.scale));
    this.motion.place(piece.matrix, piece.surface!, r.x + r.vx * t, y, r.z + r.vz * t, r.y + 0.15);
    piece.settled = turn >= 1;
  }
  finish(high: boolean, wounds: Wounds) {
    const courier = this.world.entities.get(1);
    if (!courier || !this.pieces.size) {
      this.motion.clear();
      return;
    }
    const player = courier.transform;
    this.motion.begin(courier);
    this.draw.length = 0;
    for (const piece of this.pieces.values()) {
      if (!piece.surface) continue;
      const r = piece.settled ? p.setFromMatrixPosition(piece.matrix) : piece.source;
      piece.distance = (player.x - r.x) ** 2 + (player.z - r.z) ** 2;
      if (piece.distance < 36 ** 2) this.draw.push(piece);
    }
    // Let pieces already in flight land before waking another one.
    this.draw.sort((a, b) => Number(!!b.flight) - Number(!!a.flight) || a.distance - b.distance);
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
      if (!piece.settled) this.fall(piece, active > 0 ? Math.max(0, this.world.tick - piece.source.tick) / 60 : Infinity);
      if (piece.flight && active <= 0) {
        // A HIGH to LOW switch can shrink the budget in mid-air.
        p.setFromMatrixPosition(piece.matrix);
        this.motion.place(piece.matrix, surface, p.x, -Infinity, p.z, p.y + 0.08);
        piece.flight = undefined;
      }
      if (active > 0 && this.motion.update(piece, surface, courier)) {
        piece.settled = true;
        active--;
      } else if (!piece.settled) active--;
      // The eyes of a severed head go out like those of a body.
      if (piece.overlay.y > 0) piece.overlay.y = Math.min(piece.overlay.y, fadingLight(this.world.tick - piece.source.tick));
      surface.add(piece.matrix, piece.tint, piece.overlay);
      this.vertices += surface.vertices;
      if (piece.body) wounds.fragment(piece.body, piece.source, surface, piece.matrix);
    }
    this.motion.end();
  }
  dispose() {
    this.clear();
  }
}
const roll = new Matrix4();
