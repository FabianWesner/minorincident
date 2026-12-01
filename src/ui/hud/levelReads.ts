/**
 * The per-level questions Hud.update asks (the escape vehicle's armour, an arena outline, a console prompt, roadblock
 * gates), answered by the active LevelPresentation and view config (src/levels/LN/presentation.ts). The objective
 * tracker itself comes from objectiveView (src/sim/missions/objectiveView.ts).
 */
import { levelViewConfig, presented, presentedAny } from '../../sim/missions/levelPresentation';
import type { Mission } from '../../sim/missions/Mission';
import type { ObjectiveDef } from '../../sim/missions/types';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';

type MaybeMission = Mission | null | undefined;
type Zone = { x0: number; z0: number; x1: number; z1: number };

/** The escape vehicle whose armour shows before boarding. */
export function escapeVehicle(world: SimWorld): EntitySnapshot | undefined {
  return presented(world, p => p.escapeVehicle?.(world));
}

/** The story vehicle is in its driving phase; E only climbs out of the open hatch during a hold. */
export function drivingHold(world: SimWorld, carId: number | null): boolean {
  return presentedAny(world, p => p.drivingHold?.(world, carId));
}

/** The zone of the arena fight in progress (the minimap outlines it and shows only its threats). */
export function activeArenaZone(world: SimWorld): Zone | undefined {
  return presented(world, p => p.arenaZone?.(world));
}

/** Threat pins show everywhere, or only inside the active arena where the level says so. */
export function threatPinShown(world: SimWorld, zone: Zone | undefined, at: { x: number; z: number }): boolean {
  return (
    !presentedAny(world, p => p.threatPinsInArena?.(world)) ||
    (!!zone && at.x >= zone.x0 && at.x <= zone.x1 && at.z >= zone.z0 && at.z <= zone.z1)
  );
}

/** The minimap marks optional discoveries (pickups). */
export function showsDiscoveries(world: SimWorld): boolean {
  return levelViewConfig(world.scenario).minimapDiscoveries;
}

/** The level has no home pin. */
export function hidesHomePin(mission: MaybeMission): boolean {
  return levelViewConfig(mission?.def.id).hidesHomePin;
}

/** The finale console step the courier stands at (install, hold, release), if any. */
export function finaleConsoleStep(mission: MaybeMission): ObjectiveDef | null {
  const step = levelViewConfig(mission?.def.id).consoleSteps ? mission!.interactStepInRange() : null;
  return step && ['install', 'hold', 'release'].includes(step.id) ? step : null;
}

/** Console steps ask for an explicit press instead of "hold still". */
export function explicitConsolePrompt(mission: Mission, step: ObjectiveDef): boolean {
  return levelViewConfig(mission.def.id).consoleSteps && ['hold', 'release'].includes(step.id);
}

/** The ring prompt is appended to a tracker line that already names the step. */
export function appendsRingPrompt(mission: Mission): boolean {
  return levelViewConfig(mission.def.id).consoleSteps;
}

/** The weapon panel shows before the courier carries any weapon. */
export function showsEmptyWeaponPanel(mission: MaybeMission): boolean {
  return levelViewConfig(mission?.def.id).showsEmptyWeaponPanel;
}

/** Roadblock gates. */
export function roadblockGates(world: SimWorld): readonly number[] {
  return presented(world, p => p.roadblockGates?.(world)) ?? [];
}
