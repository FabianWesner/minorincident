/** Owns read-only physical-input ledger evidence and browser event subscriptions for this level. */
import type { LedgerContext, LedgerExtension } from '../../../../playtest/ledger-policy';
export function createLedger(context: LedgerContext): LedgerExtension {
  const { world, mission, record } = context;
  world.events.on('combat.hit', event => {
    if (
      world.systems.missions === mission &&
      mission.def.id === 'L6' &&
      event.type === 'combat.hit' &&
      world.entities.get(event.targetId)?.archetype === 'infected.riot'
    ) {
      record.events.push({ ...event, targetHp: world.entities.get(event.targetId)!.health.current });
    }
  });
  return {
    attack() {},
    sample(phase) {
      if (phase !== 'capture') return {};
      return { subwayGates: world.tick % 120 || !mission.state.l6 ? undefined : structuredClone(mission.state.l6.gates) };
    },
  };
}
