/** Owns read-only physical-input ledger evidence and browser event subscriptions for this level. */
import type { LedgerContext, LedgerExtension } from '../../../../playtest/ledger-policy';
export function createLedger(context: LedgerContext): LedgerExtension {
  const { world, mission, record } = context;
  const cellarRoster = () =>
    context.roster(
      mission.def.anchors['l4-cellar-in'] ?? mission.def.anchors['l5-cellar-in'],
      mission.def.anchors['l4-cellar-door'] ?? mission.def.anchors['l5-cellar-door'],
    );
  if (mission.def.id === 'L5') record.events.push({ type: 'cellar-level-loaded', tick: world.tick, roster: cellarRoster() });
  return {
    attack(phase) {
      if (phase === 'before') {
        if (mission.def.id === 'L5' && !record.events.some(e => (e as { type?: string }).type === 'cellar-level-start'))
          record.events.push({ type: 'cellar-level-start', tick: world.tick, roster: cellarRoster() });
      }
    },
    sample() {
      return {};
    },
  };
}
