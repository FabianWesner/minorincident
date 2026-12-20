import { courierFace } from './courierFace';
import type { SurvivorVariant } from '../../data/survivor';
import type { Materials } from '../Materials';
import { color, depth, float, Fn, normalView, positionView, select, uniform } from 'three/tsl';
import type { Material, Node, NodeMaterial, Texture } from 'three/webgpu';
import { courierStencil } from './figureStencil';

/** The seated copy shares the atlas. Name the on-foot surface separately
 * so the foreground depth override cannot draw the driver over the hull. */
export function onFootCourierMaterial(materials: Materials, variant: SurvivorVariant, map: Texture) {
  const material = materials.fromTexture(`character:${variant}:tex`, map, undefined, undefined, () =>
    courierFace(materials).surface(map, variant),
  );
  material.movingFigure.value = 1;
  material.heroFigure.value = 1;
  // Only the darker female albedo needs an extra lift at night.
  if (material.heroNightLift) material.heroNightLift.value = variant === 'female' ? 1 : 0;
  return material;
}

/** Foreground contour, including a depth-tested rim near large corpses. */
export const courierForegroundOn = uniform(0);
// A wall can pass between the eye and the trigger. Keep the whole held
// assembly in front, without the x-ray contour or lifting the companion.
// Preserve depth differences within the fingers even at less than 1 m.
export const courierEyeView = uniform(0);
const eyeSlice = positionView.z.negate().mul(0.01).clamp(0, 0.1);
/** 1 while the foreground is due to a vehicle hull hiding her on foot: the full x-ray contour at every zoom. */
export const courierXray = uniform(0);
// Compress depth into a near-camera slice: the courier clears world blockers,
// while her own face, cap, hair and limbs still occlude one another correctly.
const slice = positionView.z.negate().mul(0.001).clamp(0.001, 0.1);
/** The slice is switched by this uniform, never by swapping `depthNode`. Swapping it (plus `needsUpdate`) rebuilt
 * the courier skin and her held weapon each time she passed a corpse: 0.6-1.8 s freezes during play. Off, the node
 * writes the fragment's own depth, so the look is unchanged. three copies `depthNode` into the shadow-pass material
 * too; there it always writes the light camera's own depth (a sliced shadow map made her shade herself dark). */
// A one-parameter Fn is called with the node builder (three TSLCore), so the branch is chosen per build.
const perPass = Fn((builder: { material?: { isShadowPassMaterial?: boolean } }) =>
  builder.material?.isShadowPassMaterial
    ? depth
    : select(courierEyeView.greaterThan(0.5), eyeSlice, select(courierXray.greaterThan(0.5), slice, depth)),
) as unknown as () => Node;
const courierDepth = perPass();

/** Give a courier material (body, gear, carried weapon) the switchable depth before its first compile. True when it changed. */
export function useCourierDepth(material: Material): boolean {
  courierStencil(material, courierXray.value > 0);
  const node = material as NodeMaterial;
  if (node.depthNode === courierDepth) return false;
  const edge = float(1)
    .sub(normalView.dot(positionView.negate().normalize()).abs())
    .pow(3)
    .mul(courierForegroundOn)
    .mul(0.8);
  const contour = color('#80ddce').mul(edge);
  const lit = node as unknown as { emissiveNode?: typeof contour };
  lit.emissiveNode = lit.emissiveNode ? lit.emissiveNode.add(contour) : contour;
  node.depthTest = true;
  node.depthNode = courierDepth;
  node.needsUpdate = true;
  return true;
}
