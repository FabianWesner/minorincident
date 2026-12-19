import { Capsule, ColliderDesc, World, type Collider } from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { worldAssets } from '../../../content/assets/worldDefinitions';
import { vehicleDef } from '../../../data/vehicles';
import { characterNodes } from '../../../data/survivor';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { SolidBox } from '../../../sim/world/SolidGeometry';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdClip } from '../../assets/crowd';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import type { CharacterRig } from '../rig';
import { removedJoints } from './ChangedBody';

const up = new Vector3(0, 1, 0),
  zero = new Vector3();
const axis = new Vector3(),
  start = new Vector3(),
  rotation = new Quaternion(),
  joint = new Matrix4();
const capsule = new Capsule(0, 0.1);
const skin = 0.005;

interface Obstacle {
  id: string | number;
  collider: Collider;
  inward: Vector3;
  plane: number;
  bottom: number;
  top: number;
}

/** Kinematic contact pass in world metres, after the clip, recoil and landing have all
 * contributed. Both tiers use the actual displayed joints, independent of the HIGH
 * actor-space angular drives. Reuse the local set of fixed colliders between bodies. */
export class FallContacts {
  private physics?: World;
  private readonly obstacles: Obstacle[] = [];
  private count = 0;
  private readonly root = new Vector3();
  private readonly points: Vector3[] = [];
  private readonly crown = new Vector3();
  private readonly correction = new Vector3();
  private readonly reported = new WeakMap<EntitySnapshot, number>();
  constructor(private readonly sim: SimWorld) {}

  private readonly obstacle = (box: Readonly<SolidBox> & { entityId?: number }, id: number | string) => {
    this.add(box, id);
    // The driving hull is only a belt at chassis height. Props can have a smaller
    // physics proxy too (e.g. the generator trailer). Retain both oriented boxes.
    const owner = typeof id === 'number' ? id : box.entityId;
    if (owner === undefined) return;
    const entity = this.sim.entities.get(owner);
    if (!entity) return;
    const vehicle = entity.vehicle && vehicleDef(entity.archetype);
    const size = worldAssets[vehicle?.asset ?? entity.archetype]?.dimensions;
    if (!size) return;
    const t = entity.transform;
    const prop = entity.kind === 'physics-prop' && this.sim.systems.props?.items.find(p => p.entityId === owner);
    const q = prop && prop.pose.q;
    const yaw = q ? Math.atan2(2 * (q[0] * q[2] + q[1] * q[3]), 1 - 2 * (q[1] ** 2 + q[2] ** 2)) : t.yaw;
    const floor = prop ? t.y : t.y - (vehicle ? vehicle.suspension + vehicle.wheelRadius + 0.15 : entity.traffic ? 0.5 : 0.7);
    this.add({ x: t.x, y: floor + size.y / 2, z: t.z, yaw, halfX: size.x / 2, halfY: size.y / 2, halfZ: size.z / 2 }, id);
  };

  private add(box: Readonly<SolidBox>, id: number | string) {
    const { x, y, z, halfX, halfY, halfZ, yaw = 0 } = box;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const dx = this.root.x - x,
      dz = this.root.z - z;
    const u = c * dx - s * dz,
      v = s * dx + c * dz;
    const du = Math.abs(u) - halfX,
      dv = Math.abs(v) - halfZ;
    if (du > 2 || dv > 2 || y + halfY <= this.root.y + 0.06) return;
    const world = (this.physics ??= new World(zero));
    const o = (this.obstacles[this.count] ??= {
      id,
      collider: world.createCollider(ColliderDesc.cuboid(halfX, halfY, halfZ)),
      inward: new Vector3(),
      plane: 0,
      bottom: 0,
      top: 0,
    });
    this.count++;
    o.id = id;
    o.collider.setHalfExtents(axis.set(halfX, halfY, halfZ));
    o.collider.setTranslation(box);
    o.collider.setRotation(rotation.setFromAxisAngle(up, yaw));
    o.bottom = y - halfY;
    o.top = y + halfY;
    // Cast from the root's side even if a skipped frame put the skull entirely
    // beyond a thin panel. Minimum separation alone could push it through.
    if (du > dv) o.inward.set(c, 0, -s).multiplyScalar(u < 0 ? 1 : -1);
    else o.inward.set(s, 0, c).multiplyScalar(v < 0 ? 1 : -1);
    o.plane = this.root.dot(o.inward) + Math.max(du, dv);
  }

  private cast(o: Obstacle, a: Vector3, b: Vector3, radius: number) {
    if (Math.min(a.y, b.y) - radius > o.top || Math.max(a.y, b.y) + radius < o.bottom) return;
    const n = o.inward;
    const depth = Math.max(a.dot(n), b.dot(n)) + this.correction.dot(n) + radius + skin - o.plane;
    if (depth <= 0) return;
    start.lerpVectors(a, b, 0.5).add(this.correction).addScaledVector(n, -depth);
    capsule.halfHeight = axis.subVectors(b, a).length() / 2;
    capsule.radius = radius;
    if (capsule.halfHeight) rotation.setFromUnitVectors(up, axis.normalize());
    else rotation.identity();
    const hit = o.collider.castShape(zero, capsule, start, rotation, n, 0, depth, true);
    if (hit) {
      // Move only outward (toward the root side); never into the obstacle.
      const fix = Math.min(0, hit.time_of_impact - depth - skin);
      if (fix < 0) this.correction.addScaledVector(n, fix);
    }
  }

  private solve(e: EntitySnapshot, parts: readonly string[], bone: (index: number) => Matrix4, landed: boolean) {
    const points = this.points;
    const head = parts.indexOf('head'),
      hip = parts.indexOf('hip'),
      torso = parts.indexOf('torso');
    const left = parts.indexOf('armL'),
      right = parts.indexOf('armR');
    const hidden = e.body?.missing.length ? removedJoints(e.body.missing) : [];
    for (let i = 0; i < parts.length; i++) {
      const m = bone(i);
      (points[i] ??= new Vector3()).setFromMatrixPosition(m);
      if (i === head) this.crown.set(0, 0.16, 0).applyMatrix4(m);
    }
    const offset = this.correction.set(0, 0, 0);
    let blocker: string | number | undefined;
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (let j = 0; j < this.count; j++) {
        const o = this.obstacles[j],
          x = offset.x,
          z = offset.z;
        // The head pivot is at the base of the skull. Cover the crown and
        // brow, then sweep the chest and shoulders even after a head loss.
        if (head >= 0 && !hidden.includes('head')) this.cast(o, points[head], this.crown, 0.205);
        if (hip >= 0 && torso >= 0) this.cast(o, points[hip], points[torso], 0.16);
        if (torso >= 0 && head >= 0) this.cast(o, points[torso], points[head], 0.15);
        if (left >= 0 && right >= 0) this.cast(o, points[left], points[right], 0.095);
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          if (hidden.includes(part)) continue;
          const radius = part === 'torso' || part === 'hip' ? 0.16 : part.startsWith('grove') ? 0.035 : 0.065;
          this.cast(o, points[i], points[i], radius);
        }
        if (offset.x === x && offset.z === z) continue;
        moved = true;
        blocker = o.id;
      }
      if (!moved) break;
    }
    const at = e.body?.lying?.at ?? e.survivor?.knockdown?.started;
    if (landed && blocker !== undefined && at !== undefined && this.reported.get(e) !== at) {
      this.reported.set(e, at);
      console.warn('[fall] blocked landing', {
        actor: e.id,
        blocker,
        tick: this.sim.tick,
        target: this.root.toArray(),
        correction: offset.toArray(),
      });
    }
    return offset;
  }

  private nearby(e: EntitySnapshot) {
    this.count = 0;
    this.sim.solids.visitSolids({ x: this.root.x, y: this.root.y + 0.7, z: this.root.z }, 2.5, e, this.obstacle);
    return this.count > 0;
  }
  crowd(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4, landed: boolean) {
    this.root.setFromMatrixPosition(transform);
    if (!this.nearby(e)) return;
    const offset = this.solve(e, poses.clip.parts, i => poses.part(frame, ...blend, i, joint).premultiply(transform), landed);
    transform.setPosition(this.root.add(offset));
  }
  frozen(e: EntitySnapshot, clip: CrowdClip, frame: number, transform: Matrix4) {
    this.root.setFromMatrixPosition(transform);
    if (!e.body?.lying || !this.nearby(e)) return;
    const offset = this.solve(
      e,
      clip.parts,
      i => joint.fromArray(clip.matrices, (frame * clip.parts.length + i) * 16).premultiply(transform),
      true,
    );
    transform.setPosition(this.root.add(offset));
  }
  courier(e: EntitySnapshot, rig: CharacterRig, position: Vector3, landed: boolean) {
    this.root.copy(position);
    if (!this.nearby(e)) return;
    rig.root.updateWorldMatrix(true, true);
    position.add(this.solve(e, characterNodes, i => rig[characterNodes[i]].matrixWorld, landed));
  }
  dispose() {
    this.physics?.free();
  }
}
