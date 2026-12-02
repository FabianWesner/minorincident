/** Owns read-only physical-input ledger evidence and browser event subscriptions for this level. */
import type { LedgerContext, LedgerExtension } from '../../../../playtest/ledger-policy';
import type { L7Services } from '../../../../../src/levels/L7/services';
export function createLedger(context: LedgerContext): LedgerExtension {
  const { world, mission, record } = context;
  const encounters = () => (world.levelServices.L7 as L7Services | undefined)?.encounters ?? null;
  const departure = () => (world.levelServices.L7 as L7Services | undefined)?.departure ?? null;
  world.events.on('mission.signal', event => {
    if (world.systems.missions === mission && event.type === 'mission.signal' && event.name.startsWith('l7.'))
      record.events.push({ ...event });
  });
  world.events.on('l7.follower-alarm', event => {
    if (world.systems.missions === mission) record.events.push(structuredClone(event));
  });
  return {
    attack() {},
    sample(phase) {
      if (phase !== 'capture') return {};
      return {
        evacuation:
          world.tick % 120 || !encounters()
            ? undefined
            : {
                roster: structuredClone(encounters()!.state.roster),
                boarded: [...departure()!.boarded],
                phase: departure()!.state.phase,
                status: departure()!.boardingStatus(),
              },
      };
    },
  };
}
