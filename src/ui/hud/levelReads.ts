/**
 * Every per-level read Hud.update makes, in one place. Each function names what the HUD needs (the escape vehicle's
 * armour, an arena outline, a tracker deadline, a console prompt) and reads the level state that answers it. The
 * planned LevelPresentation interface replaces these bodies without touching the HUD layout code.
 */
import { inRect, l8BossArenas, l8Route } from '../../levels/L8/data/bosses';
import { LevelSixSubway } from '../../levels/L6/LevelSixSubway';
import type { Mission } from '../../sim/missions/Mission';
import type { ObjectiveDef } from '../../sim/missions/types';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';

type MaybeMission = Mission | null | undefined;
type Zone = (typeof l8Route)[number]['zone'];

/** L8: the APC during the escape (once the vehicle yard is open, or while departing), so its armour shows before boarding. */
export function escapeVehicle(world: SimWorld, mission: MaybeMission): EntitySnapshot | undefined {
  const yardOpen = (mission?.l8?.state.arenas ?? []).every(a => a.id === 'elephant' || a.phase === 3);
  const escape =
    !!mission?.def.l8 && ((mission.state.steps.escape?.status === 'active' && yardOpen) || mission.state.steps.depart?.status === 'active');
  const carId = escape ? mission!.l8?.state.carId : undefined;
  return carId ? world.entities.get(carId) : undefined;
}

/** L9: the evacuation vehicle is in its driving phase; E only climbs out of the open hatch during a hold. */
export function drivingHold(mission: MaybeMission, carId: number | null): boolean {
  return !!(mission?.l9 && mission.l9.state.carId === carId && mission.l9.state.phase === 'driving' && mission.l9.driving);
}

/** L8: the zone of the arena fight in progress (the minimap outlines it and shows only its threats). */
export function activeArenaZone(mission: MaybeMission): Zone | undefined {
  const active = mission?.def.l8 ? mission.l8?.state.arenas.find(a => a.phase > 0 && a.phase < 3) : undefined;
  const arena = active && l8BossArenas.find(a => a.id === active.id);
  return arena ? l8Route.find(stage => stage.id === arena.id)!.zone : undefined;
}

/** L8 shows threat pins only inside the active arena. */
export function threatPinShown(mission: MaybeMission, zone: Zone | undefined, at: { x: number; z: number }): boolean {
  return !mission?.def.l8 || (!!zone && inRect(at, zone));
}

/** L10 marks optional discoveries (pickups) on the minimap. */
export function showsDiscoveries(world: SimWorld): boolean {
  return world.scenario === 'L10';
}

/** L8 has no home pin. */
export function hidesHomePin(mission: MaybeMission): boolean {
  return !!mission?.def.l8;
}

/** L1: after the hand-over the tracker shows the last completed step with a tick and no new objective. */
export function completedObjective(mission: MaybeMission, active: ObjectiveDef | undefined): ObjectiveDef | undefined {
  return !active && mission?.def.l1
    ? [...mission.def.steps].reverse().find(step => mission.state.steps[step.id].status === 'completed')
    : undefined;
}

/** L3: tracker prefix while the gates' deadline runs. */
export function deadlinePrefix(mission: MaybeMission): string {
  const remaining = mission?.def.id === 'L3' && mission.state.deadlineTicks !== null ? Math.ceil(mission.state.deadlineTicks / 60) : null;
  return remaining === null ? '' : `Gates close in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')} · `;
}

/** The point the tracker measures its distance to: none while L6 regroups, the step's own anchor on L3, else the marker. */
export function trackerDistanceAnchor<T extends { x: number; z: number }>(
  mission: MaybeMission,
  active: ObjectiveDef | undefined,
  marker: T | null | undefined,
): { x: number; z: number } | null | undefined {
  return LevelSixSubway.regroupTarget(mission) ? null : mission?.def.l3 && active ? mission.def.anchors[active.anchor] : marker;
}

/** L10 finale: the console step the courier stands at (install, hold, release), if any. */
export function finaleConsoleStep(mission: MaybeMission): ObjectiveDef | null {
  const step = mission?.def.id === 'L10' ? mission.interactStepInRange() : null;
  return step && ['install', 'hold', 'release'].includes(step.id) ? step : null;
}

/** L10 console steps ask for an explicit press instead of "hold still". */
export function explicitConsolePrompt(mission: Mission, step: ObjectiveDef): boolean {
  return mission.def.id === 'L10' && ['hold', 'release'].includes(step.id);
}

/** L10 appends the ring prompt to a tracker line that already names the step. */
export function appendsRingPrompt(mission: Mission): boolean {
  return mission.def.id === 'L10';
}

/** L1 shows the weapon panel before the courier carries any weapon. */
export function showsEmptyWeaponPanel(mission: MaybeMission): boolean {
  return !!mission?.def.l1;
}

/** L10 motorbike roadblock gates. */
export function roadblockGates(world: SimWorld): number[] {
  return Object.values(world.l10Encounters?.state.roadblockGates ?? {});
}
