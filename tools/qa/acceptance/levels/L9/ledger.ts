/** Owns read-only physical-input ledger evidence and browser event subscriptions for this level. */
import type { LedgerContext, LedgerExtension } from '../../../../playtest/ledger-policy';
import type { LevelNineCrash } from '../../../../../src/levels/L9/LevelNineCrash';
export function createLedger(context: LedgerContext): LedgerExtension {
  const { world, mission, record } = context;
  const crash = () => {
    const c = mission.controller as { id: string; level?: LevelNineCrash } | null;
    return c?.id === 'L9' ? (c.level ?? null) : null;
  };
  world.events.on('vehicle.durability-hit', event => {
    if (world.systems.missions === mission && mission.def.id === 'L9') record.events.push(structuredClone(event));
  });
  world.events.on('combat.kill', event => {
    if (world.systems.missions === mission && mission.def.id === 'L9') record.events.push(structuredClone(event));
  });
  return {
    attack() {},
    sample(phase, living) {
      if (phase !== 'capture' || mission.def.id !== 'L9') return {};
      const player = world.entities.get(1)!;
      const car = world.systems.vehicles?.active != null ? world.entities.get(world.systems.vehicles.active) : undefined;
      return {
        patrols:
          world.tick % 120
            ? undefined
            : Object.fromEntries(
                Object.entries(crash()?.state.encounters?.ids ?? {}).filter(([key]) => key.startsWith('crossing-patrol-')),
              ),
        nearbyInfected: context.nearbyInfected(living, player),
        director: context.population(),
        transport: car?.vehicle ? { id: car.id, hp: car.health.current, max: car.health.max, speed: car.vehicle.forwardSpeed } : undefined,
      };
    },
  };
}
