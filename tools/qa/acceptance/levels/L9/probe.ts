/** L9 sim-observer probe: the drive's controller phase and chasers that engage the occupied vehicle's hull. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import { Status } from '../../../../../src/sim/status/Status';
import { l9Of } from '../../../../../src/levels/L9/access';
import { isVehicleHullAttacker } from '../../../accept/census';
import type { LevelProbe } from '../probe';

export class L9Probe implements LevelProbe {
  /** Drive controller state (null on other levels). */
  capture(world: SimWorld) {
    return { l9: structuredClone(l9Of(world.systems.missions!)?.state ?? null) };
  }
  controllerPhase(world: SimWorld): string | undefined {
    return l9Of(world.systems.missions!)?.state.phase;
  }
  /** A chaser within the occupied vehicle's real hull-attack envelope is engaging it, not standing in a safe pocket. */
  vehicleHullAttacker(world: SimWorld, e: EntitySnapshot): boolean {
    const vehicleId = world.systems.vehicles?.active;
    const car = vehicleId == null ? undefined : world.systems.vehicles?.cars.get(vehicleId);
    if (!car) return false;
    const vehicle = car.entity.vehicle!,
      driver = vehicle.driver == null ? undefined : world.entities.get(vehicle.driver);
    const occupied =
      (!!driver && driver.health.current > 0 && !driver.infected) ||
      vehicle.passengers?.some(passenger => {
        const occupant = world.entities.get(passenger.id);
        return passenger.phase === 'seated' && !!occupant && occupant.health.current > 0 && !occupant.infected;
      }) === true;
    const aware = ['alerted', 'chase', 'attack', 'attracted', 'bite'].includes(e.infected!.state);
    const hullDistance = car.physics.hullDistance(e.transform.x, e.transform.z);
    const visible = world.systems.combat?.query.visible(e.transform, car.entity.transform) ?? false;
    return isVehicleHullAttacker(occupied, hullDistance, aware, visible, Status.stunned(e, world.tick));
  }
}
