/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: 360,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(
      world,
      () => world.systems.missions!.state.l6?.phase === 'first' || world.systems.missions!.state.l6?.phase === 'fails',
    );
  },
  prepare() {},
  observe() {
    return () => {};
  },
};
