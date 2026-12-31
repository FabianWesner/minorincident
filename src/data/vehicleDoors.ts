import { dCos, dSin } from '../core/deterministicMath';

/** How people get into the vehicles of a story: metres in the vehicle's own frame (+x ahead, +z its right, y over the road). */
export interface VehicleDoor {
  /** From the ground before the door over the step to where the whole body is inside: x, y of the soles, z. */
  way: readonly (readonly [number, number, number])[];
  /** What is in the way of somebody who comes round it: half length, half width. */
  hull: readonly [number, number];
  /** Leaves that stand open meanwhile, turned about their upright hinge by `open`; `on`: hangs on the leaf before it, its hinge that far from the other. */
  leaves?: readonly { node: string; open: number; on?: readonly [x: number, z: number] }[];
}
/** Ticks a leaf takes; so long nobody goes where it sweeps. */
export const vehicleDoorTicks = 24;
/** The leaves turned open by `k` of their way: angle and shift of each hinge in the vehicle's frame. */
export function vehicleLeaves(asset: string, k: number): { node: string; yaw: number; x: number; z: number }[] {
  let yaw = 0,
    x = 0,
    z = 0;
  return (vehicleDoors[asset]?.leaves ?? []).map(({ node, open, on }) => {
    if (on) {
      const c = dCos(yaw),
        s = dSin(yaw);
      x += on[0] * c + on[1] * s - on[0];
      z += on[1] * c - on[0] * s - on[1];
    } else yaw = x = z = 0;
    yaw += open * k;
    return { node, yaw, x, z };
  });
}
export const vehicleDoors: Readonly<Record<string, VehicleDoor>> = {
  // The folding door of the coach opens outwards to z -2, with steps at 0.58 m and 0.86 m behind it: they wait clear of it.
  'veh.evac-bus': {
    way: [
      [3.61, 0, -2.45],
      [3.61, 0, -1.65],
      [3.61, 0.86, -1.1],
      [3.61, 1.14, -0.5],
    ],
    hull: [4.75, 1.3],
    leaves: [
      { node: 'doorR', open: -1.396 },
      { node: 'doorR2', open: 2.793, on: [-0.5875, 0.025] },
    ],
  },
  'vehicle.fire-engine': {
    way: [
      [2.1, 0, 1.75],
      [2.1, 0, 1.25],
      [2.1, 0.92, 0.7],
      [2.1, 0.92, 0.25],
    ],
    hull: [3.75, 1.05],
  },
  // Over the tail.
  'veh.military-truck': {
    way: [
      [-4.5, 0, 0],
      [-4, 0, 0],
      [-3.3, 1.33, 0],
      [-2.6, 1.33, 0],
    ],
    hull: [3.5, 1.45],
  },
};
/** On foot at the door of a vehicle, in or out: he is the vehicle's already, but everybody still sees him walk. A wreck has no passengers: only its steps count. */
export const onVehicleStep = (e: { passengerOf?: number; hidden?: boolean; civilian?: { walkOut?: { steps?: number } | null; floorY?: number } }): boolean =>
  !e.hidden &&
  (e.passengerOf === undefined
    ? !!e.civilian?.walkOut?.steps && e.civilian.floorY !== undefined
    : !!e.civilian?.walkOut || e.civilian?.floorY !== undefined);
/** The door held open for those who get off (SimWorld.doors). */
export const vehicleDoorId = (id: number): string => `vehicle-${id}`;
