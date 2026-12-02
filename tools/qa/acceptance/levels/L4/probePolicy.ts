/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';
import { L4HoldCensus } from './hold';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: 250,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(world, () => world.systems.missions!.state.l4?.phase === 'war');
  },
  prepare() {},
  observe(world, policy, tier) {
    const hold = policy === 'stationary' ? new L4HoldCensus(world, tier) : undefined;
    return receipt => {
      if (hold) receipt.highHold = hold.finish();
    };
  },
};

/** The hold census contributed by this level's acceptance policy. */
declare module '../../../accept/probe' {
  interface NativeReceipt {
    highHold?: ReturnType<L4HoldCensus['finish']>;
  }
}
