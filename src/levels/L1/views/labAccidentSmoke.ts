import {
  type BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type PerspectiveCamera,
} from 'three/webgpu';
import { materialOpacity } from 'three/tsl';
import { seeThroughHole } from '../../../render/SeeThrough';
import { billow, chip } from './blastDebris';
import { Rng } from '../../../core/Rng';

/** Opaque accident props that the shared soft particle pool cannot do: dark smoke puffs (alpha-faded billboards with a
 * firm body) and hard glass shards / dark debris with ballistic motion. Pooled plain meshes are camera culled while
 * active and hidden when idle. They live in the scene from level load, so the pre-render pass compiles their pipelines
 * before the blast. */
const PUFFS = 150,
  PIECES = 64;
interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  born: number;
  life: number;
  size: number;
  shade: number;
}
interface Piece {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  born: number;
  life: number;
  size: number;
  spin: number;
  rot: number;
  landed: boolean;
  glass: boolean;
}

export class SmokeColumn extends Group {
  private readonly puffMeshes: Mesh[] = [];
  private readonly pieceMeshes: Mesh[] = [];
  private readonly puffs: Puff[] = [];
  private readonly pieces: Piece[] = [];
  private readonly texture: CanvasTexture | null;
  private readonly chips: BufferGeometry[];
  private readonly axis = new Vector3();
  private readonly spin = new Quaternion();
  private readonly forward = new Vector3();
  /** Game camera: puffs fade out as they grow on screen, so no single puff covers more than ~a quarter of the view. */
  camera: PerspectiveCamera | null = null;
  constructor() {
    super();
    this.texture = billow();
    this.chips = Array.from({ length: 6 }, (_, i) => chip(i < 3, i % 3));
    this.name = 'lab-accident-fx';
    const plane = new PlaneGeometry(1, 1);
    const opacity = materialOpacity.mul(seeThroughHole());
    for (let i = 0; i < PUFFS; i++) {
      const material = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        ...(this.texture ? { map: this.texture } : {}),
        opacity: 0,
      });
      // The shared courier see-through hole also opens puffs between the camera and the courier.
      material.opacityNode = opacity;
      const m = new Mesh(plane, material);
      m.visible = false;
      m.renderOrder = 3;
      this.puffMeshes.push(m);
      this.add(m);
    }
    const material = new MeshBasicNodeMaterial({ vertexColors: true, side: DoubleSide });
    for (let i = 0; i < PIECES; i++) {
      const m = new Mesh(this.chips[i % 6], material);
      m.visible = false;
      this.pieceMeshes.push(m);
      this.add(m);
    }
  }
  get puffCount(): number {
    return this.puffs.length;
  }
  get pieceCount(): number {
    return this.pieces.length;
  }
  spawnPuff(now: number, rng: Rng, x: number, y: number, z: number): void {
    if (this.puffs.length >= PUFFS) this.puffs.shift();
    this.puffs.push({
      x: x + (rng.next() - 0.5) * 0.8,
      y: y + rng.next() * 0.4,
      z: z + (rng.next() - 0.5) * 0.8,
      vx: 0.4 + (rng.next() - 0.5) * 0.5,
      vy: 1.5 + rng.next() * 0.9,
      vz: (rng.next() - 0.5) * 0.4,
      born: now,
      life: 7 + rng.next() * 2,
      size: 2.4 + rng.next() * 1.8,
      shade: rng.next(),
    });
  }
  /** Hard shard or debris chunk. `glass` = bright opaque pane fragment, else dark chunk (decided by the mesh slot). */
  spawnPiece(now: number, rng: Rng, x: number, y: number, z: number, dx: number, dz: number, glass: boolean): void {
    if (this.pieces.length >= PIECES) this.pieces.shift();
    const spread = (rng.next() - 0.5) * 2.2,
      c = Math.cos(spread),
      s = Math.sin(spread),
      speed = 3 + rng.next() * 4;
    this.pieces.push({
      x,
      y,
      z,
      vx: (dx * c - dz * s) * speed,
      vy: 2 + rng.next() * 3.5,
      vz: (dx * s + dz * c) * speed,
      born: now,
      life: 8 + rng.next() * 3,
      size: glass ? 0.14 + rng.next() * 0.18 : 0.2 + rng.next() * 0.25,
      spin: (rng.next() - 0.5) * 14,
      rot: rng.next() * 6,
      landed: false,
      glass,
    });
  }
  /** Step by render seconds; `now` is the shared fx clock, `facing` the camera orientation for billboarding. */
  advance(now: number, seconds: number, facing: Quaternion): void {
    let n = 0;
    const camera = this.camera,
      tanHalf = camera ? Math.tan((camera.fov * Math.PI) / 360) : 0;
    if (camera) camera.getWorldDirection(this.forward);
    for (let i = 0; i < this.puffs.length; ) {
      const p = this.puffs[i],
        age = now - p.born;
      if (age >= p.life) {
        this.puffs.splice(i, 1);
        continue;
      }
      i++;
      const k = age / p.life,
        m = this.puffMeshes[n++],
        grow = p.size * (1 + k * 0.9) * 0.86;
      m.visible = true;
      m.position.set(p.x + p.vx * age, p.y + p.vy * age + 0.05 * age * age, p.z + p.vz * age);
      m.quaternion.copy(facing);
      m.scale.set(grow, grow, 1);
      const mat = m.material as MeshBasicNodeMaterial;
      let near = 1;
      if (camera) {
        // At the 25 deg game camera a grown puff was taller than the screen. Cap each puff at half the screen
        // height (about 11 % of the area with its soft edge) so the column stays a column of many puffs, and fade
        // puffs that reach the camera.
        const depth =
          (m.position.x - camera.position.x) * this.forward.x +
          (m.position.y - camera.position.y) * this.forward.y +
          (m.position.z - camera.position.z) * this.forward.z;
        const limit = 0.5 * 2 * Math.max(depth, 0) * tanHalf * Math.min(1, camera.aspect); // narrower side on portrait
        if (grow > limit) m.scale.set(limit, limit, 1);
        near = Math.max(0, Math.min(1, (depth - 1.5) / 2.5));
      }
      m.visible = near > 0;
      mat.opacity = 0.92 * Math.min(1, age / 0.5) * Math.min(1, (1 - k) * 3.5) * near;
      const a = (p.shade - 0.5) * (0.63 + age * 0.26);
      m.rotateZ(a);
      m.scale.x *= 0.79 + 0.21 * p.shade;
      // Allow the darker plume to carry wisps of back-lit dust.
      mat.opacity *= 0.57;
      mat.color.setScalar(0.74 + p.shade * 0.51);
    }
    for (let i = n; i < PUFFS; i++) this.puffMeshes[i].visible = false;
    n = 0;
    for (let i = 0; i < this.pieces.length; ) {
      const q = this.pieces[i],
        age = now - q.born;
      if (age >= q.life) {
        this.pieces.splice(i, 1);
        continue;
      }
      i++;
      if (!q.landed) {
        q.vy -= 9.8 * seconds;
        q.x += q.vx * seconds;
        q.y += q.vy * seconds;
        q.z += q.vz * seconds;
        q.rot += q.spin * seconds;
        if (q.y <= 0.06) {
          q.y = 0.06;
          q.landed = true;
        }
      }
      const m = this.pieceMeshes[n++],
        size = q.size * Math.min(1, (q.life - age) / 0.6);
      m.visible = true;
      m.position.set(q.x, q.y, q.z);
      // Keep one of the six shared prisms on each moving piece even as
      // earlier fragments expire and the active pool compacts.
      const index = (q.glass ? 0 : 3) + (Math.floor(Math.abs(q.spin)) % 3);
      m.geometry = this.chips[index];
      m.scale.setScalar(size * (q.glass ? 1 : 0.65));
      if (q.landed) {
        m.position.y = 0.035;
        m.rotation.set(0, q.rot, 0);
        continue;
      }
      m.quaternion.copy(this.spin.setFromAxisAngle(this.axis.set(0.4, 1, 0.3).normalize(), q.rot));
    }
    for (let i = n; i < PIECES; i++) {
      if (!this.pieceMeshes[i].visible) break;
      this.pieceMeshes[i].visible = false;
    }
  }
  /** Prewarm-safe: leaves nothing alive. */
  reset(): void {
    this.puffs.length = 0;
    this.pieces.length = 0;
    for (const m of [...this.puffMeshes, ...this.pieceMeshes]) m.visible = false;
  }
  dispose(): void {
    this.reset();
    this.texture?.dispose();
    const seen = new Set<unknown>(this.chips);
    for (const piece of this.chips) piece.dispose();
    for (const m of [...this.puffMeshes, ...this.pieceMeshes]) {
      for (const part of [m.geometry, m.material])
        if (!seen.has(part)) {
          seen.add(part);
          (part as { dispose(): void }).dispose();
        }
    }
  }
}
