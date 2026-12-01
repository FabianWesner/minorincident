/**
 * The per-level questions GameView asks while presenting a frame, answered by the active LevelPresentation
 * (src/levels/LN/presentation.ts). Each function names what the frame needs (a closed shutter, a scripted seat, a set
 * piece's progress) and applies the answer to the district art; GameView calls them at fixed points of its frame.
 */
import { levelViewConfig, presented, presentedAny } from '../../sim/missions/levelPresentation';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import type { DistrictView } from '../DistrictView';
import type { Lighting } from '../Lighting';
import { seeThrough } from '../SeeThrough';

type Point = { x: number; z: number };

/** The carried cure canister and the released dispersal on the district art. */
export function syncCureProps(world: SimWorld, districts: DistrictView | null): void {
  districts?.setCureCollected(presentedAny(world, p => p.cureCanisterCarried?.(world)));
  const dispersal = presented(world, p => p.cureDispersal?.(world));
  if (dispersal !== undefined) districts?.setDispersalActive(dispersal);
}

/** The courier stands behind the closed fire-station shutter. */
export function fireShutterClosed(world: SimWorld): boolean {
  return presentedAny(world, p => p.courierBehindShutter?.(world));
}

/** The objective marker hides in story shots, except where the level's pulled-back framing is gameplay (L3 station
 * attack, army rescue): there the ring grows with the pull-back instead. */
export function objectiveMarkerShot(world: SimWorld, storyShot: boolean, encounterScale: number): { hidden: boolean; scale: number } {
  return levelViewConfig(world.scenario).markerInStoryShots ? { hidden: false, scale: encounterScale } : { hidden: storyShot, scale: 1 };
}

/** District set pieces driven by their trigger time: cure effigies, the falling billboard and the opening hospital. */
export function syncL10SetPieces(world: SimWorld, districts: DistrictView | null): void {
  const pieces = presented(world, p => p.cureSetPieces?.(world));
  if (!pieces) return;
  districts?.updateCureEffigies(world.tick);
  districts?.updateCureBillboard(pieces.billboard);
  districts?.updateCureHospital(pieces.hospital);
}

/** After a power change: a metro runs on its own main/emergency circuits, every other level blacks out. */
export function applyPowerChange(world: SimWorld, districts: DistrictView | null): void {
  const metro = presented(world, p => p.metroPower?.(world));
  if (metro) districts?.metroPower(metro.main, metro.emergency);
  else districts?.blackout();
}

/** Distant backdrop haze (the departure cinematic). */
export function backdropHaze(world: SimWorld): number {
  return presented(world, p => p.backdropHaze?.(world) || undefined) ?? 0;
}

/** Road dust and the released cure's dawn. Runs after the weather so the dawn is the final lighting write. */
export function applyCureLighting(world: SimWorld, lighting: Lighting | null, weatherDrawn: boolean, current: Transform | undefined): void {
  const cureFront = world.missions?.state.cureFront;
  if (weatherDrawn && current) {
    const dust = presented(world, p => p.roadDust?.(world, current));
    if (dust !== undefined) lighting?.cureRoadDust(dust);
  }
  if (cureFront) lighting?.cureDawn(cureFront.elapsed / (8 * 60));
}

/** A metro reveals with the clean cut and keeps its track rails whole; the L6 shelter uses the ordinary noise feather
 * so the courier reveal has no hard elliptical edge. */
export function applyMetroSeeThrough(world: SimWorld, current: Transform | undefined): void {
  const metro = levelViewConfig(world.scenario).metroSeeThrough || !!world.districts?.composition.districts.some(d => d.id === 'D-SUBWAY');
  const shelter = metro && !!current && current.x < 30;
  seeThrough.solidSilhouette.value = metro && !shelter ? 1 : 0;
  seeThrough.keepBand.value = metro ? 0.42 : 0.22;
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

/** Market doors and the rescue cutaway, then the metro shutter (after the door bodies are synced). */
export function syncDistrictDoors(world: SimWorld, districts: DistrictView | null): void {
  const market = presented(world, p => p.marketDoors?.(world));
  if (market && districts) {
    districts.marketDoors(market.open);
    districts.occlusion.marketRescueCutaway = market.rescueCutaway;
  }
  const shutter = presented(world, p => p.metroShutter?.(world));
  if (shutter !== undefined) districts?.updateMetroShutter(shutter);
}
