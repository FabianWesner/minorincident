import { threatSample } from './threatSample';
import { createSoftlock } from './softlock';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { installHandover, waitHandover, reportHandover, assertHandover } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return { ...ordinaryLifecyclePolicy.settings(), threatSamples: [threatSample], softlocks: [createSoftlock] };
  },
  async handover(event) {
    if (event.phase === 'install') await installHandover(event.page, event.previous);
    if (event.phase === 'wait') await waitHandover(event.page);
    if (event.phase === 'report') return reportHandover(event.page, event.out, event.tag);
    if (event.phase === 'assert') assertHandover(event.ready);
    return true;
  },
};
