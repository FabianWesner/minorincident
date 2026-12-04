import { createLedger } from './ledger';
import { threatSample } from './threatSample';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { progressBand } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return {
      ...ordinaryLifecyclePolicy.settings(),
      look: { ...ordinaryLifecyclePolicy.settings().look, epilogue: true },
      threatSamples: [threatSample],
      ledgers: [createLedger],
      recordInputs: true,
    };
  },
  describe(eyes) {
    return { ...ordinaryLifecyclePolicy.describe(eyes), progressBand: progressBand(eyes) };
  },
};
