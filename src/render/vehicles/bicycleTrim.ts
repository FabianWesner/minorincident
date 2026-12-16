import { Mesh } from 'three';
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
