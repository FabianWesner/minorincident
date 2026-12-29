/** Projects the level's companion-trace state without exposing mission keys to shared instrumentation. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { CompanionObservation } from '../../../../playtest/companion-probe';
export function readCompanion(world: SimWorld): CompanionObservation | null {
  const state = world.systems.missions?.state.l5;
  return state ? { alarm: state.alarm, survivors: state.survivors } : null;
}
