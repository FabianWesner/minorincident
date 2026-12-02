/** Installs a stationary QA input filter; the owning level decides when controls are released. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import { emptyInput } from '../../../../src/core/InputFrame';
export function stationaryInputs(world: SimWorld, stopped: () => boolean): void {
  const applyInput = world.applyInput.bind(world);
  world.applyInput = (frame, scheme) => applyInput(stopped() ? emptyInput() : frame, scheme);
}
