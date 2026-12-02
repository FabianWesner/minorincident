/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: 1800,
  passiveHoldSeconds: 240,
  stationary(world) {
    stationaryInputs(world, () => !!world.systems.missions!.state.states['charge-active']);
  },
  prepare() {},
  observe() {
    return () => {};
  },
};
