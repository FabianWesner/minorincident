import { createSoftlock } from './softlock';
import { createThreatObserver } from './threatObserver';
import { createLedger } from './ledger';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { holdAuditConfig } from './playtest';
import { loadedPerformance, verifyBodies, progressObservation, observationFields } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
import { installRailAudit, levelStart, levelFinish, cleanupRail, cleanupHold } from './playtest';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    const hold = holdAuditConfig();
    return {
      ...ordinaryLifecyclePolicy.settings(),
      look: { ...ordinaryLifecyclePolicy.settings().look, civilianFactionAllies: true },
      softlocks: [createSoftlock],
      threatObservers: [createThreatObserver],
      ledgers: [createLedger],
      traceCompanion: true,
      traceEvents: ['l5.found', 'l5.lost', 'civilian.grabbed', 'infected.attack', 'combat.hit', 'l7.follower-alarm'],
      observer: { enabled: hold.l6Hold, query: hold.query, options: { hold: hold.l6Hold, holdPhases: hold.l6HoldPhases } },
    };
  },
  describe(eyes) {
    return { ...ordinaryLifecyclePolicy.describe(eyes), fields: observationFields(eyes) };
  },
  async sample(event) {
    if (event.phase === 'loaded') await loadedPerformance(event.page);
    if (event.phase === 'bodies') await verifyBodies(event.page);
    if (event.phase === 'progress') await progressObservation(event.page, event.log);
  },
  async setup(event) {
    if (event.phase === 'observers') await installRailAudit(event.page);
    if (event.phase === 'level') await levelStart(event.page, event.out);
  },
  async report(event) {
    if (event.phase === 'level') await levelFinish(event.page, event.log);
    if (event.phase === 'rail') await cleanupRail(event.page, event.out, event.tag, event.log);
    if (event.phase === 'hold') await cleanupHold(event.page, event.out, event.tag, event.log);
  },
};
