/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: undefined,
  passiveHoldSeconds: undefined,
  stationary() {},
  prepare() {},
  observe() {
    return () => {};
  },
};
