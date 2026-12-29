/** Owns this level's stationary acceptance observation and optional census setup. */
import { armyLineVerdict, type ArmyLineVerdict } from './armyLine';
import { l3ArmySeeds } from './armySeeds';
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';

export const probePolicy: ProbePolicy = {
  async enrich(receipt) {
    const tier = receipt.tier;
    if (receipt.policy === 'complete') {
      const army = receipt.threat?.l3Squad?.army ?? null;
      const checkpoint = receipt.threat?.phases.find(phase => phase.key === 'step/checkpoint');
      receipt.l3Army = armyLineVerdict([
        { seed: 1, valid: !!receipt.run?.completed && army !== null, army, attacksPerMinute: checkpoint?.attacksPerMinute ?? null },
        ...(await l3ArmySeeds(tier)),
      ]);
    }
  },
  stationarySeconds: 90,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(world, () => world.systems.missions!.state.l3?.phase === 'attack');
  },
  prepare() {},
  observe() {
    return () => {};
  },
};

/** The army census contributed by this level's acceptance policy. */
declare module '../../../accept/probe' {
  interface NativeReceipt {
    l3Army?: ArmyLineVerdict;
  }
}
