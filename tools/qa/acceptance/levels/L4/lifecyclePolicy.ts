import { createThreatObserver } from './threatObserver';
import { createLedger } from './ledger';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { threatCapture } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return {
      ...ordinaryLifecyclePolicy.settings(),
      look: { ...ordinaryLifecyclePolicy.settings().look, directorOcclusion: true },
      threatObservers: [createThreatObserver],
      ledgers: [createLedger],
      combatAudit: true,
    };
  },
  describe(eyes) {
    return { ...ordinaryLifecyclePolicy.describe(eyes), threatCapture: threatCapture(eyes) };
  },
};
