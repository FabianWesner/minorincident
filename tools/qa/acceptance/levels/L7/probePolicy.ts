/** Owns this level's stationary acceptance observation and optional census setup. */
import { addFollowerSeeds } from '../followerSeeds';
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';
import { l7EncountersOf } from '../../../../../src/levels/L7/services';

export const probePolicy: ProbePolicy = {
  async enrich(receipt) {
    if (receipt.policy === 'complete') await addFollowerSeeds(receipt);
  },
  stationarySeconds: 240,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(world, () => !!l7EncountersOf(world)?.state.started);
  },
  prepare() {},
  observe() {
    return () => {};
  },
};
