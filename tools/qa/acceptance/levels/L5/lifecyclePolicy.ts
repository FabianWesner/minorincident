import { createLedger } from './ledger';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { auditMetro } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
import { writeMetro } from './playtest';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return {
      ...ordinaryLifecyclePolicy.settings(),
      ledgers: [createLedger],
      traceCompanion: true,
      traceEvents: ['l5.found', 'l5.lost', 'civilian.grabbed', 'infected.attack', 'combat.hit', 'l7.follower-alarm'],
    };
  },
  async sample(event) {
    if (event.phase === 'interval')
      await auditMetro({ page: event.page, metroShots: event.captures, capture: event.capture, log: event.log });
  },
  async report(event) {
    if (event.phase === 'metro') await writeMetro(event.page, event.out, event.tag);
  },
};
