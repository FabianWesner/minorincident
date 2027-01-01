/**
 * The per-level questions GameView asks while presenting a frame, answered by the active LevelPresentation
 * (src/levels/LN/presentation.ts). Each function names what the frame needs (a closed shutter, a scripted seat, a set
 * piece's progress) and applies the answer to the district art; GameView calls them at fixed points of its frame.
 */
import { presentationOf, viewConfigOf } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Transform } from '../../sim/world/types';
import type { DistrictView } from '../DistrictView';
import { seeThrough } from '../SeeThrough';
import { loadedArts } from '../districtArt';
import type { View } from '../View';
import type { LevelView } from '../levelView';

type Point = { x: number; z: number };

/** After a power change: a level view that runs its own circuits switches them, otherwise the district blacks out. */
export function applyPowerChange(views: readonly LevelView[], districts: DistrictView | null): void {
  if (!views.some(view => view.power?.())) districts?.blackout();
}

/** A district art with a solid reveal (DistrictArt.solidReveal) cuts with the clean silhouette and keeps a wide band,
 * except west of its plain-cut line; every other world uses the ordinary noise feather. Rooms under a roof are sawn open only from above. */
export function applySolidReveal(world: SimWorld, view: Pick<View, 'heroLevel' | 'filmShot'>, current: Transform | undefined): void {
  const solid = loadedArts(world.systems.districts).find(art => art.solidReveal)?.solidReveal;
  const plain = !!solid && !!current && current.x < solid.plainBelowX;
  seeThrough.solidSilhouette.value = solid && !plain ? 1 : 0;
  seeThrough.keepBand.value = solid ? 0.42 : 0.22;
  seeThrough.section.value = viewConfigOf(world).district.section && !view.heroLevel && !view.filmShot ? 1 : 0;
}

/** Buildings the occluder cut keeps whole near the courier, and an objective point the reveal must clear. Sets
 * `districts.occlusion.keepWhole/keepRoof/wholeBuildings` (a level that answers nothing leaves keepWhole/keepRoof). */
export function levelOcclusion(world: SimWorld, districts: DistrictView | null, current: Transform): Point | undefined {
  const occlusion = presentationOf(world).camera?.occlusion?.(world, current);
  if (districts) {
    districts.occlusion.wholeBuildings = !!occlusion?.wholeBuildings;
    // A level that says when buildings go as a whole never shows a vehicle cut open, whatever it answers here.
    districts.occlusion.wholeVehicles = occlusion?.wholeBuildings !== undefined;
    if (occlusion?.keepWhole !== undefined) districts.occlusion.keepWhole = occlusion.keepWhole;
    if (occlusion?.keepRoof !== undefined) districts.occlusion.keepRoof = occlusion.keepRoof;
  }
  return occlusion?.reveal;
}

/** Radius around the courier whose living infected the reveal disc clears. */
export function revealRadius(world: SimWorld): number {
  return viewConfigOf(world).camera.revealRadiusM;
}
