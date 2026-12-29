/** The burning APC from L9's last frame, resting where it landed when L10 opens (PO 2026-12-17: L10 showed an intact, clean APC on
 *  the other side of the road). Same vehicle archetype, the same exploded (charred, burning) state, the shared `crossingCrash.wreck`
 *  pose L9's landing ends on, and the hull damage stage the crossing hand-over committed. */
import { crossingCrash } from '../../content/districts/crossingCrash';
import type { CampaignSave } from '../../sim/progression/Campaign';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';

export const isCrashWreck = (e: EntitySnapshot): boolean =>
  e.archetype === crossingCrash.wreck.archetype && e.vehicle?.damage === 'exploded';

/** World install (before any campaign or resume restore, like the motorbike): one solid wreck at the crash site. */
export function stageCrashWreck(world: SimWorld): void {
  const vehicles = world.systems.vehicles;
  if (!vehicles || [...world.entities.iterate()].some(isCrashWreck)) return;
  const { archetype, x, z, yaw } = crossingCrash.wreck;
  const id = vehicles.spawn(archetype, { x, z }, yaw, 'wrecked');
  const car = world.entities.get(id)!;
  car.health.current = 0;
  // Exploded: charred and burning, never driven or entered; it already blew up in L9, so no blast. Unlike L9's scripted landing it
  // keeps its collider.
  car.vehicle!.damage = 'exploded';
  car.vehicle!.scriptedExplosionEmitted = true;
}

/** Campaign load: the hull keeps the dents it had at the crash. */
export function applyCrashWreckDamage(world: SimWorld, save: CampaignSave): void {
  const stage = save.crossingHandover?.wreckStage;
  if (stage === undefined) return;
  for (const e of world.entities.iterate()) if (isCrashWreck(e)) e.vehicle!.stage = stage;
}
