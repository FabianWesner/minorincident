import { cutMode } from '../InstancedGroup';
import { damageMaterial, damageModes } from './DamageCutaway';
import { actionTraits } from '../../data/actions/catalog';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicNodeMaterial,
  Matrix4,
  Vector3,
} from 'three/webgpu';
import { finishes, type Contact } from './ImpactSurface';

const capacity = 512,
  vertices = 96;
type Stamp = Contact & { action: string; blast: number; angle: number; serial: number; pose?: Matrix4 };
const axis = new Vector3(0, 1, 0);
const color = new Color();

/** Fixed slots in one dynamic draw. Replacing a mark never allocates a material or splits its building. */
export class ImpactMarks extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  private readonly positions = new BufferAttribute(new Float32Array(capacity * vertices * 3), 3).setUsage(DynamicDrawUsage);
  private readonly colors = new BufferAttribute(new Float32Array(capacity * vertices * 3), 3).setUsage(DynamicDrawUsage);
  private readonly normals = new BufferAttribute(new Float32Array(capacity * vertices * 3), 3).setUsage(DynamicDrawUsage);
  private readonly modes: BufferAttribute;
  readonly stamps: Stamp[] = [];
  private serial = 0;
  private readonly moving = new Set<number>();
  private readonly current = new Matrix4();
  private readonly delta = new Matrix4();
  get sequence(): number {
    return this.serial;
  }
  /** References survive LOD band changes. Translate and rotate scars along with the pushed body. */
  protected followProps(): void {
    for (const slot of this.moving) {
      const stamp = this.stamps[slot],
        matrix = stamp.motion!(this.current);
      if (!matrix) {
        this.erase(slot);
        continue;
      }
      if (stamp.pose!.equals(matrix)) continue;
      const delta = this.delta.multiplyMatrices(matrix, stamp.pose!.invert());
      stamp.point.applyMatrix4(delta);
      stamp.normal.transformDirection(delta);
      stamp.pose!.copy(matrix);
      this.drawStamp(slot, stamp);
    }
  }
  constructor() {
    super(
      new BufferGeometry(),
      damageMaterial(
        new MeshBasicNodeMaterial({
          vertexColors: true,
          side: DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        }),
      ),
    );
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('color', this.colors);
    this.geometry.setAttribute('normal', this.normals);
    this.modes = damageModes(this.geometry);
    this.name = 'scenery-scars';
    this.frustumCulled = false;
    this.reset();
  }
  discard(id: string, removed?: (point: Vector3) => boolean): void {
    for (const [slot, stamp] of this.stamps.entries()) {
      if (stamp.id === id && (!removed || removed(stamp.point))) this.erase(slot);
    }
  }
  private erase(slot: number): void {
    this.moving.delete(slot);
    const stamp = this.stamps[slot];
    stamp.serial = -Infinity;
    delete stamp.motion;
    delete stamp.owner;
    this.positions.array.fill(0, slot * vertices * 3, (slot + 1) * vertices * 3);
    this.upload(slot);
  }
  reset(): void {
    this.stamps.length = 0;
    this.moving.clear();
    this.geometry.setDrawRange(0, 0);
    this.visible = false;
  }
  stamp(hit: Contact, action: string, blast: number, direction: Vector3, viewer: Vector3): void {
    const serial = ++this.serial;
    const side = hit.normal.z * direction.x - hit.normal.x * direction.z;
    const angle = actionTraits(action)?.view?.dismember === 'blade' ? (side < 0 ? -1 : 1) * (0.78 + Math.abs(side) * 0.42) : serial * 2.4;
    let index = this.stamps.length;
    if (index >= capacity) {
      let oldest = Infinity,
        distant = false;
      for (const [i, s] of this.stamps.entries()) {
        const far = s.point.distanceToSquared(viewer) > 32 ** 2;
        if ((far && !distant) || (far === distant && s.serial < oldest)) {
          index = i;
          oldest = s.serial;
          distant = far;
        }
      }
    }
    const stamp: Stamp = { ...hit, action, blast, angle, serial };
    if (hit.motion) stamp.pose = hit.motion(new Matrix4());
    if (stamp.pose) this.moving.add(index);
    else this.moving.delete(index);
    this.stamps[index] = stamp;
    this.drawStamp(index, stamp);
    this.geometry.setDrawRange(0, this.stamps.length * vertices);
    this.visible = true;
  }
  /** A stationary scar can cross a fade boundary without a new shot. */
  protected updateCutaway(): void {
    for (let i = 0; i < this.stamps.length; i++) {
      const owner = this.stamps[i].owner;
      const mode = owner ? cutMode(owner) : 0,
        start = i * vertices;
      if (this.modes.getX(start) === Math.fround(mode)) continue;
      this.modes.array.fill(mode, start, start + vertices);
      this.modes.addUpdateRange(start, vertices);
      this.modes.needsUpdate = true;
    }
  }
  private close = false;
  /** Stamps survive a view switch, including the ones attached to moving props. */
  setStreet(close: boolean): void {
    if (this.close === close) return;
    this.close = close;
    for (const [slot, stamp] of this.stamps.entries()) {
      if (Number.isFinite(stamp.serial)) this.drawStamp(slot, stamp);
    }
  }
  private drawStamp(index: number, stamp: Stamp): void {
    const { point, normal, finish, action, blast, angle, serial } = stamp;
    const [rim, chip, shadow] = finishes[finish];
    const def = actionTraits(action);
    const sharp = def?.view?.dismember === 'blade';
    const blunt = !sharp && (def?.category === 'melee' || def?.kick);
    const scorch = blast > 0 || def?.stream;
    const rail = stamp.rail && blast > 0;
    const hole = this.close && def?.category === 'ranged' && !scorch && finish !== 'water';
    const wide = scorch
      ? rail
        ? 0.133
        : Math.min(0.46, 0.19 + blast * 0.04)
      : sharp
        ? 0.255
        : blunt
          ? 0.082
          : (def?.pellets ?? 1) > 1
            ? 0.071
            : 0.101;
    let radius = wide;
    if (hole) radius = (def.pellets ?? 1) > 1 ? 0.013 : 0.019;
    else if (this.close && sharp) radius = 0.075;
    const u = new Vector3()
      .crossVectors(Math.abs(normal.y) > 0.95 ? new Vector3(0, 0, 1) : axis, normal)
      .normalize()
      .applyAxisAngle(normal, rail ? 0 : angle);
    const v = new Vector3().crossVectors(normal, u);
    u.multiplyScalar(radius * (finish === 'wood' && !sharp ? 1.35 : 1));
    v.multiplyScalar(radius * (sharp ? (this.close ? 0.1 : 0.18) : finish === 'wood' ? 0.77 : 1));
    const centre = point.clone().addScaledVector(normal, (hole ? 0.002 : 0.009) + (serial % 7) * 0.0004);
    let cursor = index * vertices;
    const vertex = (x: number, y: number, tint: number) => {
      this.positions.setXYZ(cursor, centre.x + u.x * x + v.x * y, centre.y + u.y * x + v.y * y, centre.z + u.z * x + v.z * y);
      this.normals.setXYZ(cursor, normal.x, normal.y, normal.z);
      color.setHex(tint);
      if (hole || (this.close && sharp)) color.multiplyScalar(0.52);
      this.colors.setXYZ(cursor++, color.r, color.g, color.b);
    };
    const spoke = (a: number, r: number, c: number) => vertex(Math.cos(a) * r, Math.sin(a) * r, c);
    const step = Math.PI / 4;
    const edge = (i: number) => 0.88 + 0.19 * Math.sin(serial * 17 + (i % 8) * 23);
    for (let i = 0; i < 8; i++) {
      const a = i * step,
        b = a + step;
      const gleam = rail ? 0xed9d51 : scorch ? 0x664c39 : i % 3 === 0 ? rim : chip;
      const core = scorch ? 0x261f20 : blunt ? shadow : 0x211c22;
      const inner = hole ? 0.57 : blunt ? 0.7 : sharp ? 0.52 : 0.47;
      vertex(0, 0, core);
      spoke(a, inner, blunt ? chip : shadow);
      spoke(b, inner, core);
      spoke(a, inner, gleam);
      spoke(b, inner, gleam);
      spoke(a, edge(i), scorch ? shadow : chip);
      spoke(a, edge(i), chip);
      spoke(b, edge(i + 1), scorch ? shadow : gleam);
      spoke(b, inner, gleam);
      if (hole) {
        // A broken edge to the chip, with no long rays at eye level.
        spoke(a, edge(i), chip);
        spoke(a + 0.32, 0.95 + 0.16 * Math.cos(i), rim);
        spoke(b, edge(i + 1), shadow);
        continue;
      }
      if (rail) {
        // A hot crease and a cold exposed edge on a strip buckled out of the rail.
        const side = i < 4 ? 1 : -1,
          j = i % 4,
          x = 0.96 * side;
        const tint = j < 2 ? 0x292326 : 0xffae59;
        const w = j < 2 ? 0.34 : 0.105;
        if (j % 2 === 0) {
          vertex(-w, side * 3.6, tint);
          vertex(w, side * 3.6, shadow);
          vertex(x + w, side * 1.72, tint);
        } else {
          vertex(x + w, side * 1.72, tint);
          vertex(x - w, side * 1.72, shadow);
          vertex(0, 0, rim);
        }
        continue;
      }
      if (finish === 'water') {
        spoke(a, 1.3, rim);
        spoke(b, 1.44, rim);
        spoke(a, 1.55, chip);
        continue;
      }
      const crack = finish === 'glass';
      const tint = crack ? rim : scorch ? shadow : chip;
      spoke(a, 0.83, tint);
      spoke(a + (crack ? 0.12 : 0.29), 0.8, tint);
      spoke(a + 0.19, crack ? 2.45 + 0.7 * Math.sin(i) : blunt ? 0.82 : 1.26 + 0.2 * Math.cos(i), tint);
    }
    this.upload(index);
  }
  private upload(index: number): void {
    for (const attr of [this.positions, this.colors, this.normals]) {
      attr.addUpdateRange(index * vertices * 3, vertices * 3);
      attr.needsUpdate = true;
    }
  }
  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.reset();
  }
}
