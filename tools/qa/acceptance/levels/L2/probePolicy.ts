/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: 240,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(world, () => !!world.systems.missions!.state.l2?.doorsOpenAt);
  },
  prepare() {},
  observe() {
    return () => {};
  },
};
