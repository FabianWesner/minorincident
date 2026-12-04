import { createLedger } from './ledger';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { progressBand } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
import { threatSample } from './threatSample';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return {
      ...ordinaryLifecyclePolicy.settings(),
      look: { ...ordinaryLifecyclePolicy.settings().look, epilogue: true },
      ledgers: [createLedger],
      threatSamples: [threatSample],
      recordInputs: true,
    };
  },
  describe(eyes) {
    return { ...ordinaryLifecyclePolicy.describe(eyes), progressBand: progressBand(eyes) };
  },
};
