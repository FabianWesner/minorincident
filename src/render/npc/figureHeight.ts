import { alphaLooks } from '../../data/alphaLooks';
import { Box3, type Group } from 'three';
import { assetView } from '../../assets/viewTraits';

export const heroineStandingHeight = 1.454;
// G-26 is an absolute adult-to-heroine match. Height differences between
// adult body types come from their authored proportions, not a taller render fit.
export const adultMaleStandingHeight = heroineStandingHeight;
/** Height the couriers' delivered skins must have (within the rig check's 7 cm) before they are fitted to their standing height. */
export const courierSkinHeight = 1.49;
/** First-person eye (PO 12-17 "Feels like I'm twice as high"): 0.93 of the drawn courier (1.506 m with hair and shoes in the
 * 12-17 figure review), so adults fitted to the same standing class look her in the eye. Hip joint ~0.53 of her height. */
export const courierDrawnHeight = 1.506;
export const courierEyeHeight = 0.93 * courierDrawnHeight;
export const courierHipHeight = 0.53 * courierDrawnHeight;

/** Metres in the standing crowd frame. Children have their own authored proportions. */
export function civilianHeight(model: string): number {
  // Children keep their PROD child/adult ratios against the women's class.
  const ratio = assetView(model)?.heightRatio;
  if (ratio !== undefined) return heroineStandingHeight * ratio;
  // Adult civilians, officers and survivors use the heroine's measured height.
  if (/woman|female|mia|rosa|alvarez|lab-tech-b|depot-clerk|paramedic|civilian-adult-f/i.test(model)) return heroineStandingHeight;
  // Age and build remain in the authored silhouette; adults share the same
  // absolute standing height as the heroine.
  if (/elderly/i.test(model)) return heroineStandingHeight;
  return adultMaleStandingHeight;
}

/** Bring older 1.2–1.4 m NPC exports into the measured adult standing class.
 * Apply before baking so geometry, pivots, stride, props and every LOD share the same frame.
 */
export function fitCivilianHeight(root: Group, model: string): void {
  // q249 bakes the head edit into the mesh, but preserves authored body scale
  // in this marker. It must not disable the standing-frame fit: that fit is
  // what keeps older 1.4 m exports at adult height after the bake.
  const bounds = new Box3().setFromObject(root.getObjectByName('skin_body') ?? root),
    height = bounds.max.y - bounds.min.y;
  const target = civilianHeight(model);
  if (height > 0 && Math.abs(height / target - 1) > 0.005) {
    root.scale.multiplyScalar(target / height);
    root.updateMatrixWorld(true);
  }
}

export const alphaHeightRatio = 1.1;
export const megaAlphaHeightRatio = 1.5;
/** Drawn standing height of the scripted L10 Mega before pose lean/crouch. */
export const megaAlphaDrawnHeight = heroineStandingHeight * megaAlphaHeightRatio;
/** Height class of an infected look relative to the heroine. */
export function figureHeightRatio(id: string) {
  return alphaLooks['inf.mega-alpha'].includes(id) ? megaAlphaHeightRatio : alphaLooks['inf.alpha'].includes(id) ? alphaHeightRatio : 1;
}
/** One standing fit per packed costume, from the asset builder's LOD0 bounds.
 * Keep the same ratio for all LODs, the gait clock and the frozen corpse. */
export function infectedScale(id: string, height: number) {
  if (height <= 0) return 1;
  return (civilianHeight(id) * figureHeightRatio(id)) / height;
}
