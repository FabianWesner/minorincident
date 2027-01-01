/** The finale owns its reveal clock, its overpass stunt actor and its committed throw. It publishes attack IDs and
 * deadlines, advances the shared special resolver, and holds the stunt's default brain through public AI commands. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { megaShowingOf } from './mega/showing';

export function publishCombatStaging(world: SimWorld): void {
  const ai = world.systems.infected!,
    state = world.systems.missions?.state;
  ai.clearCombatHolds();
  const showing = state && megaShowingOf(state);
  if (showing) ai.setCombatHold(1, { revealUntil: world.tick + Math.max(1, showing.left) });
  if (state?.states['l10-overpass-mega-staged']) {
    const attackId = state.counters['l10-overpass-mega-attack'];
    for (const actor of ai.active) {
      const attack = actor.infected?.specialAttack;
      if (attack?.attackId === attackId && attack.move === 'alpha.grab-throw') ai.setCombatHold(actor.id, { attackIds: [attackId] });
    }
  }
}

export function installCombatStaging(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('brains.ready', () => publishCombatStaging(world));
  ai.events.on('actor.ready', event => {
    if (event.type !== 'actor.ready') return;
    const actor = world.entities.get(event.actorId);
    const attack = actor?.infected?.specialAttack;
    if (!actor?.infected?.pursuit || !attack || world.systems.missions?.state.actors['l10-overpass-stunt'] !== actor.id) return;
    actor.combat!.attacking = false;
    ai.setCombatHold(actor.id, { attackIds: [attack.attackId], holdBrain: true, advanceSpecial: true });
  });
}
