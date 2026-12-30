import { CylinderGeometry, Mesh, MeshLambertNodeMaterial } from 'three/webgpu';
import { Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { RiderContacts } from '../../../../src/render/characters/RiderContacts';
import { clearEye } from '../../../../src/render/game/eyeClearance';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import { ease, qaxis, qmul, qrel } from '../../core/math';
import { overNeck } from './lensRoom';
import { closing, fingerOf, type Skinning } from '../../core/skinning';

const centre = new Vector3(), along = new Vector3(), front = new Vector3();

// Sample the displayed saddle, including the transfer from its parked
// position. Do not feed this correction back into the steering heading.
export function bikeLens(camera: PerspectiveCamera, world: SimWorld, neck: number[]) {
  camera.getWorldDirection(along);
  const heading = Math.atan2(along.z, along.x);
  // Her own eyes over her neck, wherever the saddle, the bar and the length of her arms put it.
  overNeck(neck, heading, camera.position);
  clearEye(world, camera.position);
  camera.updateMatrixWorld();
}

/** The bicycle's rubber tubes sweep back towards their ends. Their named
 * nodes are just behind the actual centres. The motorbike bar is straight. */
export function barCentres(bike: RiderContacts, forward: number, inset: number, lift: number) {
  along.subVectors(bike.handL, bike.handR).normalize();
  front.crossVectors(along, centre.set(0, 1, 0).applyQuaternion(bike.orientation)).normalize();
  const up = centre.clone();
  return [bike.handL, bike.handR].map((p, i) =>
    centre.copy(p).addScaledVector(up, lift).addScaledVector(front, forward).addScaledVector(along, i ? inset : -inset).toArray());
}

/** Close the last knuckles around the rubber. Local bone axes are those
 * of the bind pose, not the standing hand's axes. */
export function closeGrip(pose: Skinning, weight: number) {
  const { local, s } = pose;
  const amount = ease(0.56, 1, weight);
  if (!amount) return;
  for (let j = 0; j < s.joints.length; j++) {
    const finger = fingerOf(s.joints[j]);
    if (!finger) continue;
    const change = (finger.thumb ? finger.side * 0.71 : closing(finger, 1) - closing(finger, 0.82)) * amount;
    const axis = s.toStand[j], delta = qrel([], axis, qmul([], qaxis([], 0, 0, 1, change), axis));
    const joint = local.subarray(4 * j, 4 * j + 4);
    qmul(joint, joint, delta);
  }
}

// The packed palms are wider than the original rubber. Keep the end of
// each grip under the little finger, including when the fork steers.
export class Rubber {
  private readonly shape = new CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2);
  private readonly material = new MeshLambertNodeMaterial({ color: '#262638' });
  private readonly pair = [new Mesh(this.shape, this.material), new Mesh(this.shape, this.material)];

  mount(model: Object3D, bar: { forward: number; inset: number; width: number; radius: number }) {
    if (this.pair[0].parent && this.pair[0].parent === model.getObjectByName('grip_l')) return;
    this.pair.forEach((mesh, i) => {
      const grip = model.getObjectByName(i ? 'grip_r' : 'grip_l');
      if (!grip) return;
      const scale = grip.getWorldScale(centre).x;
      mesh.scale.set(bar.radius, bar.radius, bar.width).divideScalar(scale);
      mesh.position.set(bar.forward, 0, (i ? -1 : 1) * (bar.inset - 0.012)).divideScalar(scale);
      grip.add(mesh);
    });
  }

  dispose() {
    this.pair.forEach(m => m.removeFromParent());
    this.shape.dispose();
    this.material.dispose();
  }
}
