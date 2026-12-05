import { l4 } from '../../../../../src/levels/L4/data';
import { l4PerimeterWalls } from '../../../../../src/levels/L4/perimeter';

/** L4-authored geometry used by the shared historical tank collision audit. */
export function historicalTankProbeData() {
  return { tankPath: l4.tank.path, perimeterWalls: l4PerimeterWalls };
}
