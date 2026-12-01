import { Vector2 } from 'three';
import type { Node } from 'three/webgpu';
import { uniform, positionWorld, vec3, mix } from 'three/tsl';
/**
 * Ground tide: one shared field a level drives (origin, radius, cinematic strength) to tint terrain, wrecks and bodies
 * behind a spreading green tide without another draw pass; radius < 0 = off. PaletteMaterial samples it.
 */
export const groundTide = { origin: uniform(new Vector2()), radius: uniform(-1), cinematic: uniform(0) };
export function tideSurface(base: Node<'vec3'>) {
  const feather = groundTide.cinematic.mul(160).add(3);
  const inside = groundTide.radius
    .sub(positionWorld.xz.distance(groundTide.origin))
    .smoothstep(feather.negate(), feather)
    .mul(groundTide.radius.greaterThanEqual(0).select(1, 0));
  // From the air (cinematic pull-out) the settled dust reads stronger so the whole level shows it.
  return mix(
    base,
    base.mul(vec3(0.72, 1.15, 0.68)).add(vec3(0.015, 0.06, 0.008).add(vec3(0.02, 0.07, 0.01).mul(groundTide.cinematic))),
    inside.mul(groundTide.cinematic.mul(0.25).add(0.45)),
  );
}
