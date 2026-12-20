import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import { pulse } from '../motion/pose';
import type { JointOffsets } from './JointOffsets';

const origin = new Vector3(),
  joint = new Matrix4(),
  scale = new Vector3(),
  q = new Quaternion(),
  color = new Color();
const axis = new Vector3(),
  up = new Vector3(0, 1, 0);
const capacity = 96;

/** The buried tip stays put. Extend the shank through the posed limb and finish
 * it with a bright washer. Draw separately so the gore switch cannot hide a pin. */
export class Nails {
  readonly mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8), new MeshBasicNodeMaterial(), capacity);
  constructor() {
    this.mesh.name = 'nail-fasteners';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, color);
  }
  draw(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4) {
    const pin = e.body?.lodged?.pin;
    if (!pin || e.health.current <= 0 || !e.combat?.statuses.some(s => s.kind === 'pinned') || this.mesh.count + 3 > capacity) return;
    const anchor = pin.zone.startsWith('leg') ? 'foot' + pin.zone.slice(-1) : pin.zone;
    const index = poses.clip.parts.indexOf(anchor);
    if (index < 0) return;
    origin.set(pin.x, pin.y, pin.z);
    axis.setFromMatrixPosition(poses.part(frame, ...blend, index, joint).premultiply(transform)).sub(origin);
    // A ground spike leans back against the shot, independent of the
    // ankle's struggle. Its head must not pivot through the shin.
    if (!pin.wall) axis.set(-0.49 * (pin.dx ?? 1), 0.39, -0.49 * (pin.dz ?? 0));
    const length = axis.length() + (pin.wall ? 0.38 : 0.07);
    if (length > 1.65) return;
    axis.normalize();
    q.setFromUnitVectors(up, axis);
    this.write(length * 0.5, 0.037, length, 0xe9f7fe);
    this.write(length, 0.112, 0.065, 0xff8a0a);
    this.write(length + 0.043, 0.067, 0.024, 0xfffce2);
  }
  private write(distance: number, radius: number, length: number, tint: number) {
    const index = this.mesh.count++;
    const center = scale.copy(origin).addScaledVector(axis, distance);
    joint.makeRotationFromQuaternion(q).setPosition(center);
    this.mesh.setMatrixAt(index, joint.scale(scale.set(radius, length, radius)));
    this.mesh.setColorAt(index, color.setHex(tint));
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

export function tug(e: EntitySnapshot, tick: number, out: JointOffsets) {
  const pin = e.body?.lodged?.pin;
  if (!pin || pin.until === e.body?.lodged?.tick || e.health.current <= 0 || tick > pin.until + 22) return;
  const side = pin.zone.endsWith('L') ? -1 : 1;
  const free = tick - pin.until;
  const release = pulse(0, 5, 22, free);
  const strain = free < 0 ? 0.18 + pulse(0, 23, 32, (tick + e.id * 11) % 32) : 0;
  const force = strain - release;
  out.add('torso', side * 0.36 * force, side * 0.44 * force, (pin.wall ? -0.5 : -0.74) * force);
  out.add('head', 0, -side * 0.36 * force, -0.47 * force);
  out.add(side < 0 ? 'armL' : 'armR', -side * 0.55 * strain, 0, (pin.wall ? -1.1 : 0.54) * force);
  out.add(side < 0 ? 'armR' : 'armL', side * 0.97 * strain, 0, 0.96 * force);
  if (!pin.wall) out.add(side < 0 ? 'legL' : 'legR', 0, 0, 0.84 * release);
}
