import { createLedger } from './ledger';
import { threatSample } from './threatSample';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { auditRoster } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return { ...ordinaryLifecyclePolicy.settings(), threatSamples: [threatSample], ledgers: [createLedger] };
  },
  async sample(event) {
    if (event.phase === 'interval') await auditRoster(event.page, event.log);
  },
};
