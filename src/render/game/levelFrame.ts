/**
 * The per-level questions GameView asks while presenting a frame, answered by the active LevelPresentation
 * (src/levels/LN/presentation.ts). Each function names what the frame needs (a closed shutter, a scripted seat, a set
 * piece's progress) and applies the answer to the district art; GameView calls them at fixed points of its frame.
 */
import { levelViewConfig, presented, presentedAny } from '../../sim/missions/levelPresentation';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import type { DistrictView } from '../DistrictView';
import { seeThrough } from '../SeeThrough';
import { loadedArts } from '../districtArt';
import type { LevelView } from '../levelView';

type Point = { x: number; z: number };

/** The courier stands behind the closed fire-station shutter. */
export function fireShutterClosed(world: SimWorld): boolean {
  return presentedAny(world, p => p.courierBehindShutter?.(world));
}

/** The objective marker hides in story shots, except where the level's pulled-back framing is gameplay (station
 * attack, army rescue): there the ring grows with the pull-back instead. */
export function objectiveMarkerShot(world: SimWorld, storyShot: boolean, encounterScale: number): { hidden: boolean; scale: number } {
  return levelViewConfig(world.scenario).markerInStoryShots ? { hidden: false, scale: encounterScale } : { hidden: storyShot, scale: 1 };
}

/** After a power change: a level view that runs its own circuits switches them, otherwise the district blacks out. */
export function applyPowerChange(views: readonly LevelView[], districts: DistrictView | null): void {
  if (!views.some(view => view.power?.())) districts?.blackout();
}

/** Distant backdrop haze (the departure cinematic). */
export function backdropHaze(world: SimWorld): number {
  return presented(world, p => p.backdropHaze?.(world) || undefined) ?? 0;
}

/** A district art with a solid reveal (DistrictArt.solidReveal) cuts with the clean silhouette and keeps a wide band,
 * except west of its plain-cut line; every other world uses the ordinary noise feather. */
export function applySolidReveal(world: SimWorld, current: Transform | undefined): void {
  const solid = loadedArts(world.districts).find(art => art.solidReveal)?.solidReveal;
  const plain = !!solid && !!current && current.x < solid.plainBelowX;
  seeThrough.solidSilhouette.value = solid && !plain ? 1 : 0;
  seeThrough.keepBand.value = solid ? 0.42 : 0.22;
}

/** The courier sits in the scripted story vehicle. */
export function scriptedSeat(world: SimWorld): boolean {
  return presentedAny(world, p => p.seatedInStoryVehicle?.(world));
}

/** Buildings the occluder cut keeps whole near the courier, and an objective point the reveal must clear. Sets
 * `districts.occlusion.keepWhole/keepRoof/wholeBuildings` (a level that answers nothing leaves keepWhole/keepRoof). */
export function levelOcclusion(world: SimWorld, districts: DistrictView | null, current: Transform): Point | undefined {
  const occlusion = presented(world, p => p.occlusion?.(world, current));
  if (districts) {
    districts.occlusion.wholeBuildings = !!occlusion?.wholeBuildings;
    if (occlusion?.keepWhole !== undefined) districts.occlusion.keepWhole = occlusion.keepWhole;
    if (occlusion?.keepRoof !== undefined) districts.occlusion.keepRoof = occlusion.keepRoof;
  }
  return occlusion?.reveal;
}

/** Radius around the courier whose living infected the reveal disc clears. */
export function revealRadius(world: SimWorld): number {
  return levelViewConfig(world.scenario).revealRadiusM;
}

/** Arena canopies thin out while the courier stands inside one. */
export function syncCanopyThinning(world: SimWorld, districts: DistrictView | null, current: Transform | undefined): void {
  const arena = current ? presented(world, p => p.canopyThinning?.(world, current)) : undefined;
  districts?.setCanopyThinning(arena?.x ?? 0, arena?.z ?? 0, arena?.radius ?? 0);
}

/** The courier climbs down from the story vehicle. */
export function scriptedDismount(world: SimWorld, courier: EntitySnapshot | undefined): boolean {
  return presentedAny(world, p => p.scriptedDismount?.(world, courier));
}

/** The army barrier boom closing. */
export function syncArmyBoom(world: SimWorld, districts: DistrictView | null): void {
  const boom = presented(world, p => p.armyBoom?.(world));
  if (boom !== undefined) districts?.updateArmyBoom(boom);
}

/** Market doors and the rescue cutaway (after the door bodies are synced). */
export function syncDistrictDoors(world: SimWorld, districts: DistrictView | null): void {
  const market = presented(world, p => p.marketDoors?.(world));
  if (market && districts) {
    districts.marketDoors(market.open);
    districts.occlusion.marketRescueCutaway = market.rescueCutaway;
  }
}
