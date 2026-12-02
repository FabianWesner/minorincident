/**
 * The per-level questions Hud.update asks (the escape vehicle's armour, an arena outline, a console prompt, roadblock
 * gates), answered by the active LevelPresentation and view config (src/levels/LN/presentation.ts). The objective
 * tracker itself comes from objectiveView (src/presentation/objectiveView.ts).
 */
import { presentationOf, viewConfigOf } from '../../presentation/levelPresentation';
import type { Mission } from '../../sim/missions/Mission';
import type { ObjectiveDef } from '../../sim/missions/types';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';

type MaybeMission = Mission | null | undefined;
type Zone = { x0: number; z0: number; x1: number; z1: number };

/** The escape vehicle whose armour shows before boarding. */
export function escapeVehicle(world: SimWorld): EntitySnapshot | undefined {
  return presentationOf(world).hud?.escapeVehicle?.(world);
}

/** The story vehicle is in its driving phase; E only climbs out of the open hatch during a hold. */
export function drivingHold(world: SimWorld, carId: number | null): boolean {
  return !!presentationOf(world).hud?.drivingHold?.(world, carId);
}

/** The zone of the arena fight in progress (the minimap outlines it and shows only its threats). */
export function activeArenaZone(world: SimWorld): Zone | undefined {
  return presentationOf(world).hud?.arenaZone?.(world);
}

/** Threat pins show everywhere, or only inside the active arena where the level says so. */
export function threatPinShown(world: SimWorld, zone: Zone | undefined, at: { x: number; z: number }): boolean {
  return (
    !!!presentationOf(world).hud?.threatPinsInArena?.(world) ||
    (!!zone && at.x >= zone.x0 && at.x <= zone.x1 && at.z >= zone.z0 && at.z <= zone.z1)
  );
}

/** The minimap marks optional discoveries (pickups). */
export function showsDiscoveries(world: SimWorld): boolean {
  return viewConfigOf(world).hud.minimapDiscoveries;
}

/** The level has no home pin. */
export function hidesHomePin(mission: MaybeMission): boolean {
  return viewConfigOf(mission?.world).hud.hidesHomePin;
}

/** The finale action label of the console step the courier stands at, if any. */
export function finaleConsoleAction(mission: MaybeMission): string | null {
  const step = viewConfigOf(mission?.world).hud.consoleSteps ? mission!.interactStepInRange() : null;
  return (step && presentationOf(mission!.world).objective?.consoleAction?.(mission!, step)?.label) ?? null;
}

/** Console steps ask for an explicit press instead of "hold still". */
export function explicitConsolePrompt(mission: Mission, step: ObjectiveDef): boolean {
  return (
    viewConfigOf(mission.world).hud.consoleSteps && !!presentationOf(mission.world).objective?.consoleAction?.(mission, step)?.explicitPress
  );
}

/** The ring prompt is appended to a tracker line that already names the step. */
export function appendsRingPrompt(mission: Mission): boolean {
  return viewConfigOf(mission.world).hud.consoleSteps;
}

/** The weapon panel shows before the courier carries any weapon. */
export function showsEmptyWeaponPanel(mission: MaybeMission): boolean {
  return viewConfigOf(mission?.world).hud.showsEmptyWeaponPanel;
}

/** Roadblock gates. */
export function roadblockGates(world: SimWorld): readonly number[] {
  return presentationOf(world).hud?.roadblockGates?.(world) ?? [];
}
