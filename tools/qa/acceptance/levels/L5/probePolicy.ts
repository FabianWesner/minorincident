/** Owns this level's stationary acceptance observation and optional census setup. */
import { addFollowerSeeds } from '../followerSeeds';
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';
import { l5 } from '../../../../../src/levels/L5/data';

export const probePolicy: ProbePolicy = {
  async enrich(receipt, replay) {
    if (receipt.seed === 1) {
      receipt.seedReceipts = [];
      for (const seed of [2, 3]) receipt.seedReceipts.push(await replay(seed));
    }
    if (receipt.seed === 1 && receipt.policy === 'complete') await addFollowerSeeds(receipt);
  },
  stationarySeconds: 240,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(
      world,
      () => !!world.systems.missions!.state.l5?.survivors.some(r => r.key === l5.firstRescue.route[0] && r.status !== 'hidden'),
    );
  },
  prepare() {},
  observe() {
    return () => {};
  },
};
