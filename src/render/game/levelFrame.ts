/**
 * Every per-level read GameView makes while presenting a frame, in one place. Each function names what the frame needs
 * (a closed shutter, a scripted seat, a set piece's progress) and reads the level state that answers it. GameView calls
 * them at the same points of its frame as before; the planned LevelPresentation interface replaces the bodies here
 * without touching the frame order.
 */
import { l2Station } from '../../levels/L2/data';
import { l8BossArenas } from '../../levels/L8/data/bosses';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot, Transform } from '../../sim/world/types';
import type { DistrictView } from '../DistrictView';
import type { Lighting } from '../Lighting';
import { seeThrough } from '../SeeThrough';

type Point = { x: number; z: number };
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** L10: the carried cure canister and its released dispersal on the district art. */
export function syncCureProps(world: SimWorld, districts: DistrictView | null): void {
  const cureCollected = world.missions?.state?.id === 'L10' && world.missions.state.items.includes('cure-canister');
  districts?.setCureCollected(!!cureCollected);
  if (world.missions?.state.id === 'L10') districts?.setDispersalActive(!!world.missions.state.states['cure-released']);
}

/** L1: the fire station shutter is still down (the courier is behind it). */
export function fireShutterClosed(world: SimWorld): boolean {
  return world.scenario === 'L1' && world.missions?.state.gates['fire-shutter'] === false;
}

/** The objective marker hides in story shots, except L3's pulled-back framing (station attack, army rescue), which is
 * gameplay: there the ring grows with the pull-back instead. */
export function objectiveMarkerShot(world: SimWorld, storyShot: boolean, encounterScale: number): { hidden: boolean; scale: number } {
  return world.scenario === 'L3' ? { hidden: false, scale: encounterScale } : { hidden: storyShot, scale: 1 };
}

/** L10 set pieces drawn by the district: cure effigies, the falling billboard and the opening hospital. */
export function syncL10SetPieces(world: SimWorld, districts: DistrictView | null): void {
  if (world.scenario !== 'L10' || !world.l10Encounters) return;
  districts?.updateCureEffigies(world.tick);
  const start = world.l10Encounters.state.billboardFallAt;
  districts?.updateCureBillboard(start === undefined ? 0 : clamp01((world.tick - start) / 60));
  const hospital = world.l10Encounters.state.hospitalOpenAt;
  districts?.updateCureHospital(hospital === undefined ? 0 : clamp01((world.tick - hospital) / 30));
}

/** After a power change: the L6 metro runs on its own main/emergency circuits, every other level blacks out. */
export function applyPowerChange(world: SimWorld, districts: DistrictView | null): void {
  const metro = world.missions?.state.l6;
  if (metro) districts?.metroPower(metro.mainPower, metro.emergency);
  else districts?.blackout();
}

/** L7 departure cinematic: distant backdrop haze. */
export function backdropHaze(world: SimWorld): number {
  return world.l7Departure?.cinematic ? 1 : 0;
}

/** L10 road dust and the released cure's dawn. Runs after the weather so the dawn is the final lighting write. */
export function applyCureLighting(world: SimWorld, lighting: Lighting | null, weatherDrawn: boolean, current: Transform | undefined): void {
  const cureFront = world.missions?.state.cureFront;
  if (world.scenario === 'L10' && weatherDrawn && current) {
    const dust = cureFront ? 0 : Math.max(0, Math.min(1, (current.x - 2880) / 120, (3650 - current.x) / 120));
    lighting?.cureRoadDust(dust);
  }
  if (cureFront) lighting?.cureDawn(cureFront.elapsed / (8 * 60));
}

/** The whole L6 metro reveals with the clean cut and keeps its track rails whole; the shelter uses the ordinary noise
 * feather so the courier reveal has no hard elliptical edge. */
export function applyMetroSeeThrough(world: SimWorld, current: Transform | undefined): void {
  const metro = world.scenario === 'L6' || !!world.districts?.composition.districts.some(d => d.id === 'D-SUBWAY');
  const l6Shelter = metro && !!current && current.x < 30;
  seeThrough.solidSilhouette.value = metro && !l6Shelter ? 1 : 0;
  seeThrough.keepBand.value = metro ? 0.42 : 0.22;
}

/** L2: the courier sits in the scripted fire truck. */
export function scriptedSeat(world: SimWorld): boolean {
  return !!world.missions?.state.l2?.seated;
}

/** Buildings the occluder cut keeps whole near the courier, and an objective point the reveal must clear (L5 Metro
 * stairs). Sets `districts.occlusion.keepWhole/keepRoof/wholeBuildings`. */
export function levelOcclusion(world: SimWorld, districts: DistrictView | null, current: Transform): Point | undefined {
  let reveal: Point | undefined;
  if (districts) districts.occlusion.wholeBuildings = world.scenario === 'L10';
  if (districts && world.scenario === 'L10')
    districts.occlusion.keepWhole = current.x >= 2990 && current.x <= 3025 ? 'prop.l10-quarantine-gantry' : 'kit.zoo-tunnel-mouth';
  if (world.scenario === 'L5') {
    const mission = world.missions,
      step = mission?.def.steps.find(item => item.id === 'metro' && mission.state.steps[item.id]?.status === 'active');
    const anchor = step && mission?.def.anchors[step.anchor],
      l5 = mission?.state.l5;
    // The cut clears the Metro kiosk only while the group is on its stairs: on the approach it reads as the entrance,
    // and once the shutter rolls the closing leaf stays drawn through the result.
    if (districts)
      districts.occlusion.keepWhole = l5 && (step || l5.shutterAt) && !(l5.metroAt && !l5.shutterAt) ? 'bld.metro-entrance' : null;
    if (anchor && !l5?.shutterAt && Math.hypot(anchor.x - current.x, anchor.z - current.z) <= 35) reveal = anchor;
  }
  // The fire station facade and roof stay whole near the bays (L1 entry and shutter beat, L2 start).
  if ((world.scenario === 'L1' || world.scenario === 'L2') && districts) {
    const bay = world.scenario === 'L2' ? { x: l2Station.x, z: l2Station.z } : world.missions?.def.anchors['fire-bay-door'];
    const nearBay = Math.hypot(current.x - (bay?.x ?? Infinity), current.z - (bay?.z ?? Infinity)) <= 24;
    districts.occlusion.keepWhole = nearBay ? 'bld.fire-station' : null;
    districts.occlusion.keepRoof = nearBay ? 'bld.fire-station' : null;
  }
  return reveal;
}

/** Radius around the courier whose living infected the reveal disc clears: the L10 finale fight spans the console yard. */
export function revealRadius(world: SimWorld): number {
  return world.scenario === 'L10' ? 18 : 3.2;
}

/** L8 enclosures: while the courier stands inside one, the crowns above it thin out. */
export function syncCanopyThinning(world: SimWorld, districts: DistrictView | null, current: Transform | undefined): void {
  const arena =
    world.scenario === 'L8' && current
      ? l8BossArenas.find(a => Math.hypot(current.x - a.centre.x, current.z - a.centre.z) < a.radius + 2)
      : undefined;
  districts?.setCanopyThinning(arena?.centre.x ?? 0, arena?.centre.z ?? 0, arena?.radius ?? 0);
}

/** L2: the courier climbs down from the truck at the market. */
export function scriptedDismount(world: SimWorld, courier: EntitySnapshot | undefined): boolean {
  return world.missions?.state.l2?.phase === 'arrived' && courier?.survivor?.scriptedClip === 'dismount';
}

/** L3: the army barrier boom closing. */
export function syncArmyBoom(world: SimWorld, districts: DistrictView | null): void {
  if (world.missions?.state.l3) {
    const at = world.missions.state.l3.barrierClosedAt;
    districts?.updateArmyBoom(at ? Math.max(0, 1 - (world.tick - at) / 42) : 1);
  }
}

/** L2 market doors and rescue cutaway, then the L5 metro shutter (after the door bodies are synced). */
export function syncDistrictDoors(world: SimWorld, districts: DistrictView | null): void {
  const marketState = world.missions?.state.l2;
  if (marketState && districts) {
    districts.marketDoors(marketState.doorsOpenAt > 0 && world.tick >= marketState.doorsOpenAt);
    districts.occlusion.marketRescueCutaway = marketState.atDoorsAt > 0 && marketState.released < marketState.trappedIds.length;
  }
  const shutterAt = world.missions?.state.l5?.shutterAt;
  if (world.scenario === 'L5') districts?.updateMetroShutter(clamp01(shutterAt ? (world.tick - shutterAt) / 120 : 0));
}
