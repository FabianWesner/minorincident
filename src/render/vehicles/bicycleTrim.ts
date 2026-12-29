import { Mesh, Vector3, type Object3D } from 'three';
import { MeshBasicNodeMaterial, OctahedronGeometry } from 'three/webgpu';
import { normalWorld, vec3, mix } from 'three/tsl';

export function bikeGlint() {
  const glint = new Mesh(
    new OctahedronGeometry(0.22),
    new MeshBasicNodeMaterial({ color: '#58ffe0', depthTest: false, transparent: true, opacity: 0.9 }),
  );
  const light = normalWorld
    .dot(vec3(0.65, 0.63, -0.43))
    .mul(0.5)
    .add(0.5);
  glint.material.colorNode = mix(vec3(0.008, 0.21, 0.24), vec3(0.67, 1.68, 1.08), light.pow(1.7));
  glint.scale.y = 1.31;
  glint.renderOrder = 80;
  return glint;
}

/** The original straight bar sat 71 cm ahead of the saddle, outside the
 * seated courier's reach. Reuse its crosspiece for a swept-back riser.
 * Both grip nodes still travel with the steering pivot on either LOD. */
export function raiseMotorbikeBar(model: Object3D) {
  const bar = model.getObjectByName('handlebar');
  const crosspiece = bar?.children.find((n): n is Mesh => n instanceof Mesh);
  if (!bar || !crosspiece || !bar.parent) return;
  const offset = new Vector3(-0.53, 0.23, 0);
  const riser = crosspiece.clone();
  riser.name = 'bar-riser';
  riser.position.copy(bar.position).addScaledVector(offset, 0.5);
  const geometry = crosspiece.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  riser.scale.z = offset.length() / geometry.boundingBox!.getSize(new Vector3()).z;
  bar.position.add(offset);
  riser.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), offset.normalize());
  bar.parent.add(riser);
}
