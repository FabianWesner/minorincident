/** How people get into the vehicles of a story: metres in the vehicle's own frame (+x ahead, +z its right, y over the road). */
export interface VehicleDoor {
  /** From the ground before the door over the step to where the whole body is inside: x, y of the soles, z. */
  way: readonly (readonly [number, number, number])[];
  /** What is in the way of somebody who comes round it: half length, half width. */
  hull: readonly [number, number];
  /** The leaf that stands open meanwhile, by how much. */
  leaf: { node: string; axis: 'y' | 'z'; open: number };
}
export const vehicleDoors: Readonly<Record<string, VehicleDoor>> = {
  // The stair well behind the folding door: 0.86 m, 1.12 m, floor at 1.14 m.
  'veh.evac-bus': {
    way: [
      [3.61, 0, -2.2],
      [3.61, 0, -1.65],
      [3.61, 0.86, -1.1],
      [3.61, 1.14, -0.5],
    ],
    hull: [4.75, 1.3],
    leaf: { node: 'doorR', axis: 'y', open: 1.5 },
  },
  'vehicle.fire-engine': {
    way: [
      [2.1, 0, 1.75],
      [2.1, 0, 1.25],
      [2.1, 0.92, 0.7],
      [2.1, 0.92, 0.25],
    ],
    hull: [3.75, 1.05],
    leaf: { node: 'doorL', axis: 'y', open: 1.15 },
  },
  // Over the tailgate, which hangs down.
  'veh.military-truck': {
    way: [
      [-4.5, 0, 0],
      [-4, 0, 0],
      [-3.3, 1.33, 0],
      [-2.6, 1.33, 0],
    ],
    hull: [3.5, 1.45],
    leaf: { node: 'tailgate', axis: 'z', open: 2.6 },
  },
};
/** The door held open for those who get off (SimWorld.doors). */
export const vehicleDoorId = (id: number): string => `vehicle-${id}`;
