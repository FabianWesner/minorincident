import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { casting, coils, panelHeight, panelWidth, panelY, shoulder, warningBoard } from './lineCastings';
import { l4PerimeterSegments, l4Wall, l4WallSlots } from '../perimeter';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { SimWorld } from '../../../sim/root/SimWorld';

/** Three batched draws at both tiers. Geometry shares l4PerimeterSegments with the wall's E26 slots: each segment shows its
 * damage stage (intact, cracked, sagging inward, fallen) and shakes when hit. */
export class MilitaryPerimeter extends Group {
  private readonly concrete = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.93 });
  private readonly wireMaterial = new MeshStandardNodeMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.62 });
  private readonly plane = new PlaneGeometry(panelWidth, panelHeight);
  private readonly texture = warningBoard();
  private readonly signMaterial = new MeshBasicNodeMaterial({ map: this.texture });
  private readonly barriers = new InstancedMesh(casting(), this.concrete, l4PerimeterSegments.length);
  private readonly wire = new InstancedMesh(coils(), this.wireMaterial, l4PerimeterSegments.length);
  private readonly signs: InstancedMesh;
  private readonly normal = new Color('#ffffff');
  private readonly highlight = new Color('#ffd166');
  constructor(private readonly world: SimWorld) {
    super();
    const signSegments = l4PerimeterSegments.filter((_, i) => i % 4 === 1);
    this.signs = new InstancedMesh(this.plane, this.signMaterial, signSegments.length * 2);
    l4PerimeterSegments.forEach((_, i) => {
      this.place(i, 0, 0);
      this.barriers.setColorAt(i, this.normal);
    });
    this.barriers.castShadow = this.barriers.receiveShadow = true;
    this.add(this.barriers, this.wire, this.signs);
  }
  private readonly m = new Matrix4();
  private readonly part = new Matrix4();
  private readonly q = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly reverse = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  private readonly back = new Quaternion();
  private readonly pos = new Vector3();
  private readonly size = new Vector3();
  private readonly axis = new Vector3();
  private readonly upDir = new Vector3();
  private readonly yAxis = new Vector3(0, 1, 0);
  /** Damage stage per segment (0 intact, 1 cracked, 2 sagging, 3 fallen) and the shake offset last drawn; -1 = not drawn yet. */
  private readonly drawn = l4PerimeterSegments.map(() => ({ stage: -1, shake: 0, color: undefined as Color | undefined }));
  private readonly segmentIds: number[] = [];
  /**
   * One segment's barrier, wire strands/barbs and sign as a rigid group pivoting on the outer foot of the wall: cracked leans 4 degrees
   * inward, sagging 14 degrees and 8 cm lower with the wire drooping, fallen lies 82 degrees over on the camp side (the wire torn away).
   */
  private place(i: number, stage: number, shake: number): void {
    const s = l4PerimeterSegments[i],
      slot = l4WallSlots[i],
      inward = slot.inward;
    const angle = [0, 0.07, 0.24, 1.43][stage],
      drop = [0, 0, 0.08, 0.05][stage];
    // Lean axis: the segment's own length axis; the sign makes the top fall toward the camp.
    this.axis.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    const sign = Math.sign(-this.axis.z * inward.x + this.axis.x * inward.z) || 1;
    this.tilt.setFromAxisAngle(this.axis, sign * angle);
    this.q.setFromAxisAngle(this.yAxis, s.yaw).premultiply(this.tilt);
    // The local Z direction points away from camp on the south and east sides.
    const inset = slot.depth / 2;
    const centre = sign * inset;
    const fx = s.x + inward.x * (shake - inset),
      fz = s.z + inward.z * (shake - inset);
    const at = (lx: number, ly: number, lz: number) =>
      this.pos
        .set(lx, ly, lz)
        .applyQuaternion(this.q)
        .add(this.upDir.set(fx, -drop, fz));
    const jointGap = 0.025;
    this.m.compose(at(0, 0, centre), this.q, this.size.set(s.length - jointGap, 1, 1));
    this.barriers.setMatrixAt(i, this.m);
    const standing = stage < 3;
    this.part.compose(
      at(0, shoulder, centre),
      this.q,
      standing ? this.size.set(s.length, stage === 2 ? 0.54 : 1, 1) : this.size.setScalar(0),
    );
    this.wire.setMatrixAt(i, this.part);
    if (i % 4 === 1) {
      // Printed on both sides. Don't mirror the text on the far face.
      const first = (i - 1) / 2;
      const height = panelY - (stage === 2 ? 0.144 : 0);
      const offset = 0.054;
      this.size.setScalar(standing ? 1 : 0);
      this.part.compose(at(0, height, centre + offset), this.q, this.size);
      this.signs.setMatrixAt(first, this.part);
      this.part.compose(at(0, height, centre - offset), this.back.copy(this.q).multiply(this.reverse), this.size);
      this.signs.setMatrixAt(first + 1, this.part);
    }
  }
  private segment(i: number): EntitySnapshot | undefined {
    const cached = this.world.entities.get(this.segmentIds[i]);
    if (cached?.barricade?.slot.id === l4WallSlots[i].id) return cached;
    const e = this.world.entities.values().find(x => x.barricade?.slot.id === l4WallSlots[i].id);
    if (e) this.segmentIds[i] = e.id;
    return e;
  }
  update(): void {
    const s = this.world.systems.missions?.state.l4;
    this.visible = !!s && s.phase === 'war';
    if (!this.visible) return;
    const feedback = this.world.controls.blockedMove,
      active = feedback && feedback.until > this.world.tick,
      tick = this.world.tick;
    let moved = false,
      colored = false;
    l4PerimeterSegments.forEach((seg, i) => {
      const e = this.segment(i),
        b = e?.barricade,
        f = !e || !b ? 1 : b.intact ? e.health.current / Math.max(1, e.health.max) : 0;
      const stage = f <= 0 ? 3 : f <= l4Wall.sag ? 2 : f <= l4Wall.crack ? 1 : 0,
        age = b ? tick - b.hitTick : 99;
      const shake = stage < 3 && age < 12 ? Math.sin(age * 2) * 0.05 * (1 - age / 12) : 0,
        last = this.drawn[i];
      if (last.stage !== stage || last.shake !== shake) {
        this.place(i, stage, shake);
        last.stage = stage;
        last.shake = shake;
        moved = true;
      }
      const color =
        active && Math.hypot(seg.x - feedback.point.x, seg.z - feedback.point.z) < 4
          ? this.highlight
          : stage
            ? this.damaged[stage - 1]
            : this.normal;
      if (last.color !== color) {
        this.barriers.setColorAt(i, color);
        last.color = color;
        colored = true;
      }
    });
    if (colored) this.barriers.instanceColor!.needsUpdate = true;
    if (moved) {
      this.barriers.instanceMatrix.needsUpdate = true;
      this.wire.instanceMatrix.needsUpdate = true;
      this.signs.instanceMatrix.needsUpdate = true;
      this.barriers.computeBoundingSphere();
    }
  }
  /** Cracked, sagging and fallen concrete read darker and dustier. */
  private readonly damaged = [new Color('#d9d2c4'), new Color('#a8a090'), new Color('#7d7668')];
  dispose(): void {
    this.barriers.dispose();
    this.wire.dispose();
    this.signs.dispose();
    this.wire.geometry.dispose();
    this.barriers.geometry.dispose();
    this.plane.dispose();
    this.concrete.dispose();
    this.wireMaterial.dispose();
    this.signMaterial.dispose();
    this.texture.dispose();
  }
}
