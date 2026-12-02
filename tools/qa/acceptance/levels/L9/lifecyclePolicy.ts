import { threatSample } from './threatSample';
import { sessionCli } from './sessionCli';
import { createLedger } from './ledger';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { auditEvacuation } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
import { installStallDeath, writeStallDeath, observeTilt, cleanupTilt } from './playtest';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return {
      ...ordinaryLifecyclePolicy.settings(),
      look: { ...ordinaryLifecyclePolicy.settings().look, hatchVisibility: true, attachedVisibility: true },
      threatSamples: [threatSample],
      cli: sessionCli,
      ledgers: [createLedger],
    };
  },
  async setup(event) {
    if (event.phase === 'entry') await installStallDeath(event.page);
  },
  async sample(event) {
    if (event.phase === 'frame') await observeTilt(event.page);
    if (event.phase === 'interval') await auditEvacuation(event.page, event.log);
  },
  async report(event) {
    if (event.phase === 'artifacts') await writeStallDeath(event.page, event.out, event.tag);
    if (event.phase === 'geometry') await cleanupTilt(event.page, event.out, event.tag, event.log);
  },
};
