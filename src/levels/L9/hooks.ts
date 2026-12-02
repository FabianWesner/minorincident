/** Level 9 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { civilianCar, markDestructible } from '../../sim/district/destruction';
import { l9Course } from './data';
import { l9Of } from './access';
import { surfaceUnder } from '../../content/districts/decorationSurface';

const crashPhases = ['dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'];

export const level9Hooks: LevelSimHooks = {
  layout: {
    /** The crossing's parked stock, sheds and roadblock props are destructible. */
    prepare: layouts =>
      markDestructible(
        layouts,
        p => {
          if (civilianCar(p.assetId)) p.destruction = { class: 'vehicle' };
          if (p.assetId === 'bld.shed' || p.assetId === 'bld.garage-detached') p.destruction = { class: 'timber' };
          if (p.assetId === 'prop.barricade' || p.assetId === 'prop.jersey-barrier' || p.assetId === 'prop.sandbag-pallet')
            p.destruction = { class: 'metal-prop' };
        },
        district => district === 'D-CROSSING',
      ),
  },
  props: {
    /** Regenerated route dressing changed placement ids: an older save's streamed pushable keeps its saved pose. */
    keepsUnknownPushables: () => true,
  },
  vehicles: {
    /** Off the crossing's asphalt the damaged APC tops out at 12 m/s. */
    floorSpeedCapMs(world, car) {
      const district = world.systems.districts?.districts.find(d => d.id === 'D-CROSSING');
      if (!district) return undefined;
      const p = car.transform;
      return surfaceUnder(district.layout, p.x - district.origin[0], p.z - district.origin[1]) !== 'asphalt' ? 12 : undefined;
    },
  },
  /** Soldiers rescue a grabbed evacuee first. */
  allies: { rescueFirst: (world, id) => !!l9Of(world.systems.missions)?.driving.state.evacuating.includes(id) },
  contact: {
    /** The timed evacuation escort must not be pinned or reversed by the crowd it crosses (infected still attack it). */
    separationExempt: (world, e) => !!l9Of(world.systems.missions)?.driving.fallingBack(e),
    /** Match the crowded pack's single correction pass during the truck walk; three civilian passes could undo the next
     *  tick's entire forward step. */
    singleSeparationPass: (world, e) => l9Of(world.systems.missions)?.driving.state.evacuationAt != null && !!e.civilian?.survivor,
  },
  /** The courier fights from the APC's hatch; the crash sequence and the Mega's exit hold her. */
  courierMode(world, mode) {
    const l9 = l9Of(world.systems.missions);
    if (mode === 'hatch') return !!l9?.driving.hatch;
    return mode === 'held' && crashPhases.includes(l9?.state.phase ?? '');
  },
  residency: { support: world => l9Of(world.systems.missions)?.driving.busSupport() },
  respawn: {
    /** An infected pushed off the respawn anchor lets go of the APC. */
    push(world, e) {
      if (e.attachedTo === undefined) return;
      const vehicle = world.entities.get(e.attachedTo)?.vehicle;
      if (vehicle) {
        vehicle.attached = vehicle.attached.filter(id => id !== e.id);
        if (vehicle.apcBoarders) delete vehicle.apcBoarders[e.id];
        delete e.attachedTo;
        e.transform.y = (world.systems.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.7;
      }
    },
  },
  drivesActor(world, e, point) {
    const l9 = l9Of(world.systems.missions);
    if (point === 'pose') return !!l9?.driving.ownsPose(e);
    // The checkpoint restored the occupied APC. An on-foot admission at the same anchor is inside its hull and would
    // suppress all driving input: the courier goes back to the hatch instead.
    if (point !== 'respawn' || l9?.state.phase !== 'driving' || world.systems.vehicles?.active == null) return false;
    l9.driving.safeBridgeStart(true);
    l9.driving.poseHatch();
    world.physics.playerCollider!.setEnabled(false);
    return true;
  },
  /** The APC crew: never a target, and human while the mission plays. */
  protects: (world, e, how, playing) => (how === 'untargeted' || playing) && !!l9Of(world.systems.missions)?.driving.protectsCrew(e),
  civilians: {
    /** Hidden grabbed evacuees keep their struggle clock; the drive owns the civilians it claims. */
    step(world, e, point) {
      const driving = l9Of(world.systems.missions)?.driving;
      if (!driving) return undefined;
      if (point === 'hidden') return e.civilian!.state === 'grabbed' && driving.state.roster.includes(e.id) ? 'held' : undefined;
      return point === 'free' && driving.claims(e) ? 'skip' : undefined;
    },
    /** At the trucks, a survivor struggles free after three seconds of holding. */
    strugglesFree(world, e) {
      const evacuation = l9Of(world.systems.missions)?.driving.state,
        tick = world.tick;
      return (
        !!evacuation &&
        evacuation.evacuationAt !== null &&
        evacuation.roster.includes(e.id) &&
        !evacuation.evacuated.includes(e.id) &&
        tick >= evacuation.evacuationAt + l9Course.evacuation.doorWaitTicks &&
        tick - e.civilian!.entered >= 180
      );
    },
  },
};
