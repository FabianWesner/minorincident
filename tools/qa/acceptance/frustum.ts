import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { levelQaPackages } from './levels/registry';

const camera = new PerspectiveCamera(25, 16 / 9, 0.1, 600),
  offset = new Vector3(),
  projected = new Vector3(),
  frustum = new Matrix4();

function setCamera(target: { x: number; y: number; z: number }, scale: number): void {
  offset.setFromSphericalCoords(19 * scale, Math.PI * 0.3, Math.PI / 4);
  camera.position.set(target.x + offset.x, target.y + offset.y, target.z + offset.z);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateMatrixWorld(true);
}

/** Projects a world point through the shared native tools camera at a level-authored framing pose. */
export function headlessCameraContains(
  point: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  scale: number,
): boolean {
  setCamera(target, scale);
  projected.set(point.x, point.y, point.z).project(camera);
  return Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && Math.abs(projected.z) < 1;
}

/** One native headless camera for every level's spawn visibility, with scale supplied by that level's QA contribution. */
export function followFrustum(world: SimWorld, zoom = 1, source?: PerspectiveCamera): void {
  if (source) {
    camera.copy(source);
    frustum.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    world.systems.infected?.director.setFrustum(frustum.elements, camera.position);
    return;
  }
  const player = world.entities.get(1)!.transform,
    scale = levelQaPackages().find(qa => qa.id === world.scenario)?.diagnostics.viewScale?.(world) ?? 1,
    y = Math.max(0, player.y - 0.72);
  setCamera({ x: player.x, y, z: player.z }, zoom * scale);
  frustum.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  world.systems.infected?.director.setFrustum(frustum.elements, camera.position);
}
