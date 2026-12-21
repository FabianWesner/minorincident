import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import type { EntitySnapshot } from '../../../sim/world/types';
import { pulse } from '../motion/pose';
import type { JointOffsets } from './JointOffsets';

const up = new Vector3(0, 1, 0);

/** Fixed world-space sizes, regardless of skeleton scale or distance to the pin. */
export class NailBatch {
  readonly mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 6), new MeshBasicNodeMaterial(), 128);
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly point = new Vector3();
  private readonly color = new Color();

  constructor() {
    this.mesh.name = 'nail-fasteners';
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, this.color);
    this.mesh.count = 0;
  }
  draw(tip: Vector3, direction: Vector3, length: number, fade: number, moving = false, gauge = 1) {
    if (this.mesh.count + 2 > this.mesh.instanceMatrix.count) return;
    this.rotation.setFromUnitVectors(up, direction);
    this.point.copy(tip).addScaledVector(direction, -length / 2);
    this.write(0.007 * gauge * fade, length, moving ? 0xd1e4ee : 0x7f919f);
    this.point.addScaledVector(direction, -length / 2);
    this.write(0.014 * gauge * fade, 0.009 * gauge * fade, moving ? 0x586776 : 0xc9d9df);
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }
  private write(radius: number, length: number, color: number) {
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, this.matrix.compose(this.point, this.rotation, this.scale.set(radius, length, radius)));
    this.mesh.setColorAt(i, this.color.setHex(color));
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
