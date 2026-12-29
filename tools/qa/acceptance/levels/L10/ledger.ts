import { l10PursuitOf } from '../../../../../src/levels/L10/services';
/** Owns read-only physical-input ledger evidence and browser event subscriptions for this level. */
import type { LedgerContext, LedgerExtension } from '../../../../playtest/ledger-policy';
import type { L10Services } from '../../../../../src/levels/L10/services';
export function createLedger(context: LedgerContext): LedgerExtension {
  const { world, mission, record } = context;
  const encounters = () => (world.levelServices.L10 as L10Services | undefined)?.encounters ?? null;
  return {
    attack(phase, source, target) {
      if (phase === 'after') {
        if (mission.def.id === 'L10')
          record.events.push({
            type: 'regional-attack-start',
            tick: world.tick,
            source,
            target,
            player: { ...world.entities.get(1)!.transform },
          });
        if (mission.def.id === 'L10' && mission.state.states['charge-active'])
          record.events.push({
            type: 'charge-attack-start',
            tick: world.tick,
            source,
            target,
            charge: mission.state.counters['charge-ticks'],
          });
      }
    },
    sample(phase, living) {
      if (phase !== 'capture' || mission.def.id !== 'L10') return {};
      const player = world.entities.get(1)!;
      return {
        finale: {
          charge: mission.state.counters['charge-ticks'],
          active: !!mission.state.states['charge-active'],
          mega: l10PursuitOf(world)?.entity()
            ? {
                id: l10PursuitOf(world)!.state.id,
                mode: l10PursuitOf(world)!.state.mode,
                ...l10PursuitOf(world)!.entity()!.transform,
                arenaDistance: Math.hypot(
                  l10PursuitOf(world)!.entity()!.transform.x - mission.def.anchors['cure-console'].x,
                  l10PursuitOf(world)!.entity()!.transform.z - mission.def.anchors['cure-console'].z,
                ),
              }
            : null,
        },
        patrols:
          world.tick % 120
            ? undefined
            : Object.fromEntries(
                Object.entries(encounters()?.state.spawned ?? {}).filter(
                  ([key]) => key.startsWith('corridor-patrol-') || key.startsWith('corridor-wanderer-'),
                ),
              ),
        nearbyInfected: context.nearbyInfected(living, player),
        director: context.population(),
      };
    },
  };
}
