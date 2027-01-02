import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { ease } from '../../core/math';

/** Behind a dark opening nobody is drawn, for from above one looks over the cut wall; he comes out of the dark with his last step to the frame. */
export function outOfTheDark({ emerging, doorLane: way }: EntitySnapshot, x: number, z: number): number {
  if (!emerging || !way?.dark) return 1;
  return ease(-0.7, -0.1, (x - way.x) * way.ox + (z - way.z) * way.oz);
}
