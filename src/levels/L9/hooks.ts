/** Level 9 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';

export const level9Hooks: LevelSimHooks = {
  /** Soldiers rescue a grabbed evacuee first. */
  rescueFirst: (world, id) => !!world.missions?.l9?.driving.state.evacuating.includes(id),
  /** The timed evacuation escort must not be pinned or reversed by the crowd it crosses (infected still attack it). */
  separationExempt: (world, e) => !!world.missions?.l9?.driving.state.fallbackBoarding?.[e.id],
  /** Match the crowded pack's single correction pass during the truck walk; three civilian passes could undo the next
   *  tick's entire forward step. */
  singleSeparationPass: (world, e) => world.missions?.l9?.driving.state.evacuationAt != null && !!e.civilian?.survivor,
  hatchCombat: world => !!world.missions?.l9?.driving.hatch,
  residencySupport: world => world.missions?.l9?.driving.busSupport(),
  /** The crash sequence and the Mega's exit hold the courier. */
  playerHeld: world => ['dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(world.missions?.l9?.state.phase ?? ''),
  /** An infected pushed off the respawn anchor lets go of the APC. */
  onRespawnPush(world, e) {
    if (e.attachedTo === undefined) return;
    const vehicle = world.entities.get(e.attachedTo)?.vehicle;
    if (vehicle) {
      vehicle.attached = vehicle.attached.filter(id => id !== e.id);
      if (vehicle.apcBoarders) delete vehicle.apcBoarders[e.id];
      delete e.attachedTo;
      e.transform.y = (world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.7;
    }
  },
  /** The checkpoint restored the occupied APC. An on-foot admission at the same anchor is inside its hull and would
   *  suppress all driving input: the courier goes back to the hatch instead. */
  respawnOverride(world) {
    const l9 = world.missions?.l9;
    if (l9?.state.phase !== 'driving' || world.vehicles?.active == null) return false;
    l9.driving.safeBridgeStart(true);
    l9.driving.poseHatch();
    world.physics.playerCollider!.setEnabled(false);
    return true;
  },
  ownsPose: (world, e) => !!world.missions?.l9?.driving.ownsPose(e),
  crewProtected: (world, e) => !!world.missions?.l9?.driving.protectsCrew(e),
  storyProtected: (world, e, playing) => playing && !!world.missions?.l9?.driving.protectsCrew(e),
};
