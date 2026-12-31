import { cutMode } from '../InstancedGroup';
import { damageMaterial, damageModes } from './DamageCutaway';
import { actionTraits } from '../../data/actions/catalog';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Mesh,
  MeshBasicNodeMaterial,
  Matrix4,
  Sphere,
  Vector3,
} from 'three/webgpu';
import { finishes, measureSurfaceReach, REACH_RAYS, tangentBasis, type Contact } from './ImpactSurface';

const capacity = 512,
  vertices = 96;
const REACH_DIST_SQ = 24 * 24;
const FAR_MARK_RADIUS = 0.068;
type Stamp = Contact & { action: string; blast: number; angle: number; serial: number; pose?: Matrix4; distant?: boolean };
const color = new Color();
const tintA = new Color();
const tintB = new Color();
const _u0 = new Vector3();
const _v0 = new Vector3();
const _centre = new Vector3();

function mixHex(a: number, b: number, t: number): number {
  tintA.setHex(a).lerp(tintB.setHex(b), t);
  return tintA.getHex();
}

function reachLimit(reach: Float32Array, cx: number, cy: number): number {
  let theta = Math.atan2(cy, cx);
  if (theta < 0) theta += Math.PI * 2;
  const f = (theta / (Math.PI * 2)) * REACH_RAYS;
  const k0 = Math.floor(f) & (REACH_RAYS - 1);
  const k1 = (k0 + 1) & (REACH_RAYS - 1);
  return Math.min(reach[k0], reach[k1]);
}

function stampCoreTint(finish: Contact['finish'], scorch: boolean, bullet: boolean): number {
  if (finish === 'wood') return scorch ? 0x1d110a : 0x24150c;
  if (finish === 'metal') return bullet ? 0x161f29 : 0x263442;
  if (finish === 'brick') return bullet ? 0x291815 : scorch ? 0x45261e : 0x572b20;
  if (finish === 'plaster') return bullet ? 0x2b221e : scorch ? 0x4d3d35 : 0x624d42;
  if (finish === 'stone') return bullet ? 0x232120 : scorch ? 0x3b3734 : 0x4c4742;
  return scorch ? 0x282120 : 0x211c22;
}

function stampInnerTint(finish: Contact['finish'], lit: number): number {
  const [, chip, shadow] = finishes[finish];
  if (finish === 'wood') return mixHex(0x3a2113, 0x6b4325, lit);
  if (finish === 'metal') return mixHex(0x1d2b38, 0x6f8494, lit);
  if (finish === 'brick') return mixHex(0x522920, 0x7a3d2d, 0.35 + lit * 0.5);
  if (finish === 'plaster') return mixHex(0x5a473d, 0x7d6558, 0.35 + lit * 0.5);
  if (finish === 'stone') return mixHex(0x46413c, 0x69635c, 0.35 + lit * 0.5);
  return mixHex(shadow, chip, 0.45 + lit * 0.25);
}

function stampRimTint(finish: Contact['finish'], outer: boolean, lit: number): number {
  const [rim, chip] = finishes[finish];
  if (finish === 'wood') return outer ? mixHex(0x845830, 0xa2794b, 1 - lit) : mixHex(0x724924, 0x966a3b, lit);
  if (finish === 'metal') return outer ? mixHex(0x4d6070, 0x8296a4, 1 - lit) : mixHex(0x3c4e5c, 0x7c909e, lit);
  if (finish === 'brick') return outer ? mixHex(0x8f6954, 0xa67e67, 0.5) : mixHex(0x9b725b, 0xb28870, lit);
  if (finish === 'plaster') return outer ? mixHex(0x8a7969, 0x9e8c7b, 0.5) : mixHex(0x978574, 0xab9886, lit);
  if (finish === 'stone') return outer ? mixHex(0x827b71, 0x989085, 0.5) : mixHex(0x8f877d, 0xa49c91, lit);
  return outer ? mixHex(chip, rim, 0.35) : mixHex(chip, rim, 0.5);
}

function stampLayout(stamp: Stamp, close: boolean) {
  const { normal, finish, action, blast, angle, serial, reach } = stamp;
  const def = actionTraits(action);
  const sharp = def?.view?.dismember === 'blade';
  const blunt = !sharp && (def?.category === 'melee' || def?.kick);
  const scorch = Boolean(blast > 0 || def?.stream);
  const rail = Boolean(stamp.rail && blast > 0);
  const bullet = def?.category === 'ranged' && !scorch;
  const hole = close && bullet && finish !== 'water';
  let radius = scorch
    ? rail
      ? 0.088
      : Math.min(0.18, 0.11 + blast * 0.012)
    : sharp
      ? 0.22
      : blunt
        ? 0.082
        : (def?.pellets ?? 1) > 1
          ? 0.072
          : 0.118;
  if (hole) radius = (def.pellets ?? 1) > 1 ? 0.013 : 0.019;
  else if (close && sharp) radius = 0.075;
  else if (stamp.distant) radius = Math.min(radius, FAR_MARK_RADIUS);

  let rot = rail ? 0 : angle;
  if (finish === 'wood' && !sharp && Math.abs(normal.y) < 0.5) rot = Math.PI / 2 + Math.sin(serial * 11) * 0.12;
  if (reach) {
    let maxR = 0;
    for (let k = 0; k < REACH_RAYS; k++) if (reach[k] > maxR) maxR = reach[k];
    if (maxR < 0.014) return undefined;
    const uSpan = reach[0] + reach[8],
      vSpan = reach[4] + reach[12];
    const minSpan = Math.min(uSpan, vSpan);
    if (!hole && !sharp && radius > minSpan * 0.52) radius = Math.max(0.032, Math.min(radius, minSpan * 0.52));
    if (finish === 'wood' && !sharp) {
      if (uSpan > vSpan * 1.35) rot = Math.sin(serial * 11) * 0.12;
      else if (vSpan > uSpan * 1.25) rot = Math.PI / 2 + Math.sin(serial * 11) * 0.12;
    }
  }
  const scaleU = radius * (sharp ? 1 : finish === 'wood' ? 1.38 : finish === 'metal' ? 1.12 : 1.06);
  const scaleV = radius * (sharp ? (close ? 0.1 : 0.18) : finish === 'wood' ? 0.56 : finish === 'metal' ? 0.86 : 0.94);
  return { sharp, scorch, bullet, hole, rot, scaleU, scaleV };
}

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
  private readonly reachPool = Array.from({ length: capacity }, () => new Float32Array(REACH_RAYS));
  private readonly viewFrustum = new Frustum();
  private readonly projView = new Matrix4();
  private readonly hitSphere = new Sphere();
  private hasFrustum = false;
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
    this.onBeforeRender = (_renderer, _scene, camera) => {
      this.projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.viewFrustum.setFromProjectionMatrix(this.projView);
      this.hasFrustum = true;
    };
    this.reset();
  }
  discard(id: string, removed?: (point: Vector3) => boolean): void {
    for (const [slot, stamp] of this.stamps.entries()) {
      if (stamp.id === id && (!removed || removed(stamp.point))) this.erase(slot);
    }
  }
  /** Take away the marks whose surface has broken off. */
  protected sweep(gone: (point: Vector3) => boolean): void {
    for (const [slot, stamp] of this.stamps.entries()) if (Number.isFinite(stamp.serial) && gone(stamp.point)) this.erase(slot);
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
    this.hasFrustum = false;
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
    let reach = hit.reach;
    let distant = false;
    if (!reach && hit.surface) {
      const near = hit.point.distanceToSquared(viewer) <= REACH_DIST_SQ;
      const visible = !this.hasFrustum || this.viewFrustum.intersectsSphere(this.hitSphere.set(hit.point, 0.75));
      if (near && visible) {
        const slotReach = this.reachPool[index];
        if (
          measureSurfaceReach(
            hit.surface.geometry,
            hit.surface.matrixWorld,
            hit.point,
            hit.normal,
            hit.surface.flipped,
            hit.surface.faceIndex,
            slotReach,
          )
        ) {
          reach = slotReach;
        }
      } else {
        distant = true;
      }
    }
    const stamp: Stamp = { ...hit, surface: undefined, reach, action, blast, angle, serial, distant };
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
    const layout = stampLayout(stamp, this.close);
    if (!layout) {
      this.positions.array.fill(0, index * vertices * 3, (index + 1) * vertices * 3);
      return this.upload(index);
    }
    const { point, normal, finish, serial, reach } = stamp;
    const { sharp, scorch, bullet, hole, rot, scaleU, scaleV } = layout;

    tangentBasis(normal, _u0, _v0);
    const cosRot = Math.cos(rot),
      sinRot = Math.sin(rot);
    _centre.copy(point).addScaledVector(normal, (hole ? 0.002 : 0.008) + (serial % 7) * 0.0004);
    let cursor = index * vertices;
    const vertex = (x: number, y: number, tint: number) => {
      let cx = x * scaleU * cosRot - y * scaleV * sinRot;
      let cy = x * scaleU * sinRot + y * scaleV * cosRot;
      if (reach) {
        const dist = Math.hypot(cx, cy);
        if (dist > 1e-5) {
          const limit = reachLimit(reach, cx, cy);
          if (dist > limit) {
            cx *= limit / dist;
            cy *= limit / dist;
          }
        }
      }
      this.positions.setXYZ(cursor, _centre.x + _u0.x * cx + _v0.x * cy, _centre.y + _u0.y * cx + _v0.y * cy, _centre.z + _u0.z * cx + _v0.z * cy);
      this.normals.setXYZ(cursor, normal.x, normal.y, normal.z);
      color.setHex(tint);
      if (hole || (this.close && sharp)) color.multiplyScalar(0.55);
      this.colors.setXYZ(cursor++, color.r, color.g, color.b);
    };

    const sectors = 10,
      step = (Math.PI * 2) / sectors;
    const coreTint = stampCoreTint(finish, scorch, bullet);
    const r1Base = hole ? 0.62 : sharp ? 0.56 : finish === 'wood' ? 0.66 : finish === 'metal' ? 0.7 : 0.74;
    const r2Base = 1.02;
    const jitter = (k: number) => {
      const idx = ((k % sectors) + sectors) % sectors;
      if (finish === 'metal') return 0.97 + 0.04 * Math.sin(serial * 13 + idx * 19);
      if (finish === 'wood') return 0.88 + 0.14 * Math.sin(serial * 17 + idx * 29);
      return 0.9 + 0.12 * Math.sin(serial * 17 + idx * 23);
    };
    const spokeScale = (ang: number, r2: number): number => {
      if (!reach) return 1;
      const lx = Math.cos(ang) * r2,
        ly = Math.sin(ang) * r2;
      const cx = lx * scaleU * cosRot - ly * scaleV * sinRot,
        cy = lx * scaleU * sinRot + ly * scaleV * cosRot;
      const dist = Math.hypot(cx, cy);
      if (dist <= 1e-5) return 1;
      const limit = reachLimit(reach, cx, cy);
      return dist > limit ? limit / dist : 1;
    };
    const spoke = (ang: number, r: number, c: number) => vertex(Math.cos(ang) * r, Math.sin(ang) * r, c);

    for (let i = 0; i < sectors; i++) {
      const a = i * step,
        b = a + step;
      const ja = jitter(i),
        jb = jitter(i + 1);
      const r2aRaw = r2Base * ja,
        r2bRaw = r2Base * jb;
      const sa = spokeScale(a, r2aRaw),
        sb = spokeScale(b, r2bRaw);
      const r1a = r1Base * (0.94 + 0.06 * ja) * sa,
        r1b = r1Base * (0.94 + 0.06 * jb) * sb;
      const r2a = r2aRaw * sa,
        r2b = r2bRaw * sb;
      const litA = Math.max(0, Math.min(1, 0.5 - Math.sin(a + rot) * 0.5));
      const litB = Math.max(0, Math.min(1, 0.5 - Math.sin(b + rot) * 0.5));
      const ia = stampInnerTint(finish, litA),
        ib = stampInnerTint(finish, litB);
      const raIn = stampRimTint(finish, false, litA),
        rbIn = stampRimTint(finish, false, litB);
      const raOut = stampRimTint(finish, true, litA),
        rbOut = stampRimTint(finish, true, litB);

      vertex(0, 0, coreTint);
      spoke(a, r1a, ia);
      spoke(b, r1b, ib);
      spoke(a, r1a, raIn);
      spoke(b, r1b, rbIn);
      spoke(a, r2a, raOut);
      spoke(a, r2a, raOut);
      spoke(b, r1b, rbIn);
      spoke(b, r2b, rbOut);
    }

    const end = (index + 1) * vertices;
    while (cursor < end) vertex(0, 0, coreTint);
    this.upload(index);
  }
  private upload(index: number): void {
    const start = index * vertices * 3,
      count = vertices * 3;
    this.positions.addUpdateRange(start, count);
    this.positions.needsUpdate = true;
    this.colors.addUpdateRange(start, count);
    this.colors.needsUpdate = true;
    this.normals.addUpdateRange(start, count);
    this.normals.needsUpdate = true;
  }
  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.reset();
  }
}
