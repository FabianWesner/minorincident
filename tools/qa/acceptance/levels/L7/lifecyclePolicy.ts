import { createLedger } from './ledger';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { auditRoster } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
import { threatSample } from './threatSample';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return { ...ordinaryLifecyclePolicy.settings(), ledgers: [createLedger], threatSamples: [threatSample] };
  },
  async sample(event) {
    if (event.phase === 'interval') await auditRoster(event.page, event.log);
  },
};
