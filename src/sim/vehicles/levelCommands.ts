/** Level-owned vehicle commands that keep the mutable transition and autopilot state inside the vehicle package. */
import type { Vehicles } from './Vehicles';
import type { CarTransition } from './types';
import type { EntitySnapshot } from '../world/types';
import type { DriveIntent } from './VehicleBody';

export function setAutopilot(vehicles: Vehicles, id: number, drive: (intent: DriveIntent, entity: EntitySnapshot) => void): void {
  vehicles.autopilot.set(id, drive);
}

export function setTransition(vehicles: Vehicles, transition: CarTransition | null): void {
  vehicles.transition = transition;
}
