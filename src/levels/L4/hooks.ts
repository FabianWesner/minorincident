import { perimeterDefence } from './allyTactics';
import { isLiveSoldier, l4Senses, sirenActive } from './senses';
/** Level 4 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { levelFourLayouts } from './layout';
import { worldAssets } from '../../content/assets/worldDefinitions';
import { overlaps, type Hull } from '../../sim/steering/PickupPlacement';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { l4, l4Route, l4RoutePose, l4ConvoyStations, l4ConvoyPose } from './data';
import { l4Of } from './access';
import { runsIn } from './war/squad';
import { l4BarricadeSlots } from './barricades';

const route = l4Route(),
  stations = l4ConvoyStations(route.length);
/** The convoy's stop poses (scripted, no physics vehicle) and its travel corridor: no pack appears in a passing wheel. */
const convoyStops: Hull[] = l4.convoy.vehicles.map((v, i) => ({
  ...l4ConvoyPose(route, stations.end[i], i, stations.end[i]),
  length: v.len,
  width: v.wid,
}));
const convoyLane: Hull[] = Array.from({ length: Math.ceil(route.length / 2) + 1 }, (_, i) => ({
  ...l4RoutePose(route, Math.min(route.length, i * 2)),
  length: 3,
  width: 4,
}));

export const level4Hooks: LevelSimHooks = {
  layout: {
    geometry: {
      /** The neighbourhood stock is destructible; the war's own combat dressing ('l4-*') stays intact. */
      prepare: layouts => markDestructible(levelFourLayouts(layouts), neighbourhoodStock('l4-')),
    },
    barricades: {
      slots: l4BarricadeSlots,
    },
    placement: {
      pickupBlocked(at, radius) {
        if ([...convoyStops, ...convoyLane].some(h => overlaps(at, h, radius + 0.5))) return true;
        const fuel = worldAssets['veh.fuel-truck'].dimensions,
          tank = worldAssets['veh.tank'].dimensions,
          end = l4.tank.path.at(-1)!;
        return (
          overlaps(at, { ...l4.fuelTruck, length: fuel.x, width: fuel.z }, radius + 0.3) ||
          overlaps(at, { x: end[0], z: end[1], yaw: Math.PI / 2, length: tank.x, width: tank.z }, radius + 0.3)
        );
      },
    },
  },
  /** The off-duty quartermaster only until he hands over the machine gun (the turn starts on that same issue tick):
   * a non-fighting story actor the mission strictly needs; every soldier/armed civilian fighting in the war is mortal.
   * No infected picks out the reserve until its run in from beyond the picture ends. */
  protects(world, e, how, playing) {
    const l4s = world.systems.missions?.state.l4;
    if (how === 'untargeted') return runsIn(l4s?.squadIds, e);
    return how === 'stays-human' && playing && !!l4s && !l4s.gunAt && e.id === l4s.qmId;
  },

  infected: {
    senses: l4Senses,
    targetBias(world, _observer, target, isCourier) {
      if (!sirenActive(world) || isCourier || !isLiveSoldier(target)) return undefined;
      return -l4.opening.threat.soldierBiasM;
    },
  },
  allies: {
    tactics: perimeterDefence,
    /** Arrivals pressing the courier (the plaza cohort) shrug off allied rifle stagger. */
    stagger(world, victim) {
      if (!l4Of(world.systems.missions)) return undefined;
      const pressure = victim.infected?.pressureTarget;
      return pressure?.id === 1 && world.tick < pressure.until ? 0 : undefined;
    },
  },
};
