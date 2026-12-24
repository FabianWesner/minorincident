import type { PreparedCivilian } from '../npc/prepareCivilianGeometry';
import { Matrix4, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from 'three';
import type { CharacterRig } from './rig';
import type { CourierGroundContacts } from './CourierGroundContacts';
import { LimbIK } from './LimbIK';
import { stepAt, lowerTread, type StreetHeight } from '../GroundField';
import { ease, pulse } from './motion/pose';

const heightTolerance = 0.02;
const normalStrideRise = 0.116;
const heelClearance = 0.07;
const toeClearance = 0.008;
const soleLength = 0.174;
const fullContactM = 0.24;
const topOfStepM = 0.55;

/** Keep script-authored heights (including a seat or a high step) while
 * fitting ordinary travel to the displayed surface. */
export function rootHeight(x: number, y: number, z: number, street?: StreetHeight) {
  const h = street?.(x, z);
  const step = lowerTread(street, x, z);
  if (h != null && step && Math.abs(y - step.height) < heightTolerance) return h;
  return h != null && Math.abs(h - y) < normalStrideRise ? h : y;
}

/** Take the weight over the lip across a stride. The legs still use the
 * unfiltered surface, including the raised stone between the two floors. */
export function courierHeight(x: number, z: number, base: number, street: StreetHeight) {
  const step = stepAt(street, x, z);
  if (!step || z >= step.pavingZ) return base;
  const { landingZ, pavingZ, lipZ } = step;
  const paving = street(x, pavingZ),
    landing = street(x, landingZ),
    lip = street(x, lipZ);
  if (paving == null || landing == null || lip == null) return base;
  const transfer = ease(pavingZ - soleLength / 2, lipZ - soleLength, z);
  const lift = pulse(landingZ + soleLength, lipZ - soleLength / 2, pavingZ - soleLength, z);
  return paving + (landing - paving) * transfer + (lip - landing) * lift;
}

const legResponseS = 0.044;
const maxLagM = 0.12;
const maxRiseM = 0.52;
const resetAfterS = 0.15;

/** The collision capsule can climb a kerb in a single tick. Spread its
 * vertical impulse over the weight transfer. Shoe IK still samples the
 * actual surface and a replay cut or seat change resets the filter. */
export class StepHeight {
  private at = -Infinity;
  private height = 0;

  reset() {
    this.at = -Infinity;
  }

  follow(target: number, time: number) {
    const dt = time - this.at;
    const lag = this.height - target;
    this.at = time;
    if (dt < 0 || dt > resetAfterS || Math.abs(lag) > maxRiseM) this.height = target;
    else this.height = target + Math.max(-maxLagM, Math.min(maxLagM, lag * Math.exp(-dt / legResponseS)));
    return this.height;
  }
}

/** Import the rounded rubber band at the bottom of the shoes once.
 * Separate faces in the glTF share corners, so discard duplicates before
 * probing the terrain. Transform from bind space into the ankle frame. */
function soles(model: Object3D) {
  const mesh = model.getObjectByName('skin_body') as SkinnedMesh | undefined;
  const result = new Map<Object3D, Vector3[]>();
  if (!mesh?.isSkinnedMesh) return result;
  const { position, skinIndex } = mesh.geometry.attributes;
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    // A step can catch the upper edge of the rubber, just outside the
    // narrower contact patch under the rounded heel.
    if (position.getY(i) > 0.0621) continue;
    const index = skinIndex.getX(i);
    const bone = mesh.skeleton.bones[index];
    if (!bone.name.startsWith('foot')) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[index]);
    const vertices = result.get(bone) ?? [];
    if (!vertices.some(v => v.distanceToSquared(point) < 0.000001)) vertices.push(point.clone());
    result.set(bone, vertices);
  }
  return result;
}

/** Correct an intersecting shoe without lifting the upper body off the
 * parcel or altering the trajectory of a kick. Preserve the knee's bend
 * plane, including during the crouch to take the bat off the rack. */
export class ShoeContacts {
  private readonly legs: LimbIK[];
  private readonly soles: Map<Object3D, Vector3[]>;
  private readonly point = new Vector3();
  private readonly hip = new Vector3();
  private readonly target = new Vector3();
  private readonly bend = new Vector3();
  private readonly axis = new Vector3();
  private readonly rotation = new Quaternion();
  constructor(
    private readonly rig: CharacterRig,
    model: Object3D,
  ) {
    this.soles = soles(model);
    this.legs = [new LimbIK(rig.legL, rig.shinL, rig.footL), new LimbIK(rig.legR, rig.shinR, rig.footR)];
  }

  /** A high step can arrest the body before the advancing toe reaches
   * the edge. Look one shoe beyond it and raise only the swinging leg. */
  private leadingStep(leg: LimbIK, street: StreetHeight, base: number) {
    const ankle = this.target.setFromMatrixPosition(leg.end.matrixWorld);
    const forward = this.axis.set(1, 0, 0).transformDirection(this.rig.root.matrixWorld);
    const behind = this.point.setFromMatrixPosition(this.rig.root.matrixWorld).sub(ankle).dot(forward);
    if (behind >= 0) return 0;
    const ahead = this.point.copy(ankle).addScaledVector(forward, 2 * soleLength);
    const height = street(ahead.x, ahead.z);
    if (height == null) return 0;
    const step = height - base;
    const weight = ease(normalStrideRise, fullContactM, step) * ease(topOfStepM, fullContactM, step);
    return Math.max(0, height - ankle.y) * weight;
  }

  update(street: StreetHeight, gait?: CourierGroundContacts) {
    this.rig.root.updateWorldMatrix(true, true);
    const base = this.point.setFromMatrixPosition(this.rig.root.matrixWorld).y;
    for (const [i, leg] of this.legs.entries()) {
      let rise = gait?.swinging(i) ? this.leadingStep(leg, street, base) : 0;
      for (const v of this.soles.get(leg.end) ?? []) {
        const p = this.point.copy(v).applyMatrix4(leg.end.matrixWorld);
        const y = street(p.x, p.z);
        if (y == null || y <= p.y) continue;
        // Bring the leading toe up as the body crosses a tall riser.
        // A hard height cutoff makes the entire sole jump on one frame.
        const lift = ease(topOfStepM, fullContactM, y - base);
        rise = Math.max(rise, (y - p.y) * lift);
      }
      if (rise < 0.0005) continue;
      this.hip.setFromMatrixPosition(leg.upper.matrixWorld);
      this.target.setFromMatrixPosition(leg.end.matrixWorld);
      this.axis.subVectors(this.target, this.hip).normalize();
      this.bend.setFromMatrixPosition(leg.middle.matrixWorld).sub(this.hip);
      this.bend.addScaledVector(this.axis, -this.bend.dot(this.axis));
      leg.end.getWorldQuaternion(this.rotation);
      if (this.bend.lengthSq() < 1e-8) this.bend.set(1, 0, 0).applyQuaternion(this.rotation);
      this.target.y += rise;
      leg.solve(this.target, this.bend.normalize(), this.rotation, 1, true);
    }
  }
}

/** Residents share a palette skeleton. Cache the corners of each actual
 * sole in that skeleton once, then bend the stepping leg independently
 * when a planted foot meets the garage lip or the curb. */
export function crowdShoes(baked: PreparedCivilian, surface: () => StreetHeight | undefined) {
  const { parts, binds } = baked.clip;
  const { position, _parts } = baked.geometry.attributes;
  const bands = ['footL', 'footR'].map(name => {
    const index = parts.indexOf(name);
    const inverse = new Matrix4().fromArray(binds!, index * 16);
    const corners: Vector3[] = [];
    for (let i = 0; i < position.count; i++) {
      if (_parts.getX(i) !== index || position.getY(i) > 0.012) continue;
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(inverse);
      if (!corners.some(q => q.distanceToSquared(p) < 0.000001)) corners.push(p);
    }
    return corners;
  });
  const point = new Vector3();
  const rise = (side: number, matrix: Matrix4, base: number) => {
    const street = surface();
    let need = 0;
    for (const v of bands[side]) {
      const p = point.copy(v).applyMatrix4(matrix);
      const h = street?.(p.x, p.z);
      const floor = h != null && Math.abs(h - base) < 0.27 ? Math.max(base, h) : base;
      need = Math.max(need, floor - p.y);
    }
    return need;
  };
  // Both edges of the drawn soles, for the roll of the foot.
  return Object.assign(rise, { points: bands });
}

/** Keep the supporting sole on its tread during a stationary gesture. */
export function stepStance(street: StreetHeight | undefined, x: number, floor: number, z: number) {
  const step = stepAt(street, x, z);
  if (!step) return;
  const { lipZ, edgeZ, height } = step;
  if (Math.abs(floor - height) < heightTolerance && z > lipZ - soleLength && z < edgeZ)
    return { plantOffset: { x: 0, z: Math.max(lipZ - heelClearance, Math.min(lipZ - toeClearance, z)) - z } };
  if (floor < normalStrideRise && z >= edgeZ) return { plantOffset: { x: 0, z: Math.max(0, edgeZ + heelClearance - z) } };
}
