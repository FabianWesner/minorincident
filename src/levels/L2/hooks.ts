/** Level 2 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { vehicleDef } from '../../data/vehicles';
import { overlaps, type Hull } from '../../sim/steering/PickupPlacement';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { l2TruckPath } from './data';
import { levelTwoLayouts } from './layout';
import { l2BarricadeSlots } from './barricades';
import { l2Of } from './access';

const truck = vehicleDef('vehicle.fire-engine');
const truckLane: Hull[] = l2TruckPath
  .filter((_, i) => i % 4 === 0)
  .map(p => ({ x: p.x, z: p.z, yaw: p.yaw, length: truck.length, width: truck.width }));
truckLane.push({ ...l2TruckPath.at(-1)!, length: truck.length, width: truck.width });

export const level2Hooks: LevelSimHooks = {
  layout: {
    geometry: {
      /** The L1 aftermath (props, toys) carries into the same neighbourhood. */
      prepare: (layouts, { carry }) => markDestructible(levelTwoLayouts(layouts, carry), neighbourhoodStock()),
    },
    barricades: {
      slots: l2BarricadeSlots,
    },
    placement: {
      pickupBlocked: (at, radius) => truckLane.some(h => overlaps(at, h, radius + 0.3)),
    },
  },
  /** The crew walks to Engine 3 and boards through the boarding service during the alarm. */
  civilians: {
    step: (world, e, point) =>
      // Everybody from the market runs as the rescue sends him.
      (point === 'free' && l2Of(world.systems.missions)?.boardCrew(e)) ||
      (point === 'intent' && world.systems.missions?.state.l2?.trappedIds.includes(e.id))
        ? 'skip'
        : undefined,
  },
  /** The trapped non-fighting civilians stay human inside the market until the doors open (the firefighter crew is mortal). */
  protects(world, e, how, playing) {
    const l2 = world.systems.missions?.state.l2;
    // The six firefighters are fighting allies (no damage immunity or scripted survival at any tick). Only the trapped
    // non-fighting civilians remain story-protected while sealed behind the market glass, until the doors open.
    return how === 'stays-human' && playing && !!l2 && !l2.doorsOpenAt && l2.trappedIds.includes(e.id);
  },
  infected: {
    /** Two of the authored rescue arrivals stay reserved for firefighter conversions during the rescue window (other
     *  pedestrians cannot take that headroom first); the firefighters themselves may use every slot. */
    turnReserve(world, victim, reserved) {
      if (!l2Of(world.systems.missions)) return reserved;
      const l2 = world.systems.missions!.state.l2;
      const rescueTurns = !!l2?.doorsOpenAt && world.tick - l2.doorsOpenAt <= 90 * 60;
      if (!rescueTurns) return reserved;
      if (l2!.crewIds.includes(victim.id)) return 0;
      const crewTurns = l2!.crewIds.filter(id => !!world.entities.get(id)?.infected).length;
      return reserved + Math.max(0, 2 - crewTurns);
    },
  },
};
