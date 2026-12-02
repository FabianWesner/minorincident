/** Level 4 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import type { SimWorld } from '../../sim/root/SimWorld';
import { l4BreakableLine, levelFourLayouts } from './layout';
import { worldAssets } from '../../assets/worldDefinitions';
import { overlaps, type Hull } from '../../sim/steering/PickupPlacement';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { l4, l4Route, l4RoutePose, l4ConvoyStations, l4ConvoyPose, l4InfectedArchetypes } from './data';
import { l4Of } from './access';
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

const breakableLine = new Set(l4BreakableLine.map(line => line.placementId));
/** The low military wire every native archetype vaults. */
const wire = { group: 'l4-wall', climbers: l4InfectedArchetypes };

/** The L4 mission state while the L4 story runs. */
const story = (world: SimWorld) => (l4Of(world.systems.missions) ? world.systems.missions!.state.l4 : undefined);

export const level4Hooks: LevelSimHooks = {
  layout: {
    /** The neighbourhood stock is destructible; the war's own combat dressing ('l4-*') stays intact. */
    prepare: layouts => markDestructible(levelFourLayouts(layouts), neighbourhoodStock('l4-')),
    barricades: l4BarricadeSlots,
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
    /** The fairground's breakable perimeter line replaces the authored fence placements. */
    replacedPlacements: districtId => (districtId === 'D-FAIR' ? breakableLine : undefined),
  },
  contact: {
    passengerHull: (world, e) => l4Of(world.systems.missions)?.passengerHull(e),
    clearOfMovingVehicles: (world, at, e, radius) => l4Of(world.systems.missions)?.clearOfMovingVehicles(at, e, radius),
    /** Traffic detours round the standing courier's combat rings during the war and the collapse. */
    courierRingDetour(world) {
      const phase = story(world)?.phase;
      return phase === 'war' || phase === 'collapse';
    },
  },
  /** The quartermaster until he hands over the gun. */
  protects(world, e, how, playing) {
    const l4s = world.systems.missions?.state.l4;
    return how === 'stays-human' && playing && !!l4s && !l4s.gunAt && e.id === l4s.qmId;
  },
  props: { wire: () => wire },
  civilians: { clearsStaleCower: () => true, nativeInfectedModels: () => true, refugeDoors: () => true },
  infected: {
    wideClearanceM: () => 0.7,
    pressMarksArmyApproach: () => true,
    contactBiteOnMove: () => true,
    courierRingSlots: () => true,
    nativeContactArchetypes: () => l4InfectedArchetypes,
    keepsDownedHorde: () => true,
    /** A breach Alpha stops right at a rail that is not open yet (the generic arrival band can stop just beyond its reach). */
    scriptArrivalM(world, e) {
      if (!l4Of(world.systems.missions) || !e.infected?.alphaType) return undefined;
      const line = world.systems.missions!.state.l4;
      const breach = line?.director.alphaJobs.find(job => job.alphaId === e.id)?.breach;
      return breach && !line?.breaches?.[breach]?.openAt ? 0.1 : undefined;
    },
    armyRetreating: world => story(world)?.phase === 'collapse',
    /** Once the third line broke, directed pursuits close on retreating soldiers at chase pace (the army kited the walk). */
    pressAtChasePace: world => !!story(world)?.director.lines[2].brokeAt,
  },
  allies: {
    perimeter: () => l4.perimeter,
    civiliansGuardHaven: () => true,
    releasesRunAtPost: () => true,
    /** Arrivals pressing the courier (the plaza cohort) shrug off allied rifle stagger. */
    stagger(world, victim) {
      if (!l4Of(world.systems.missions)) return undefined;
      const pressure = victim.infected?.pressureTarget;
      return pressure?.id === 1 && world.tick < pressure.until ? 0 : undefined;
    },
  },
};
