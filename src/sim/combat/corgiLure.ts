/** The courier's G action: calls the available corgi and leaves the 5 s lure zone at its feet. */
import type { InputFrame } from '../../core/InputFrame';
import { action, actionTraits } from '../../data/actions/catalog';
import { actionTicks } from '../../data/actions/schema';
import { lureCompanion } from '../npc/corgiLure';
import type { SimWorld } from '../root/SimWorld';
import { Status } from '../status/Status';
import type { Loadout } from './Loadout';

export function tryCorgiLure(world: SimWorld, loadout: Loadout, frame: InputFrame, canUseCarriedWeapon: boolean): void {
  if (!frame.corgiLure) return;
  const player = world.entities.get(1)!,
    hasLure =
      world.systems.progression?.campaign?.ownedActions.some(id => actionTraits(id)?.companion) ||
      (['LEFT', 'RIGHT'] as const).some(side => loadout.state[side].rack.some(slot => actionTraits(slot.id)?.companion)),
    companion = lureCompanion(world);
  if (
    !hasLure ||
    !companion ||
    player.health.current <= 0 ||
    !canUseCarriedWeapon ||
    world.systems.mountedGun?.mounted ||
    Status.stunned(player, world.tick) ||
    world.tick < (loadout.state.corgiReady ?? 0)
  )
    return;
  const def = loadout.definition('ability.corgi-lure') ?? action('ability.corgi-lure'),
    tick = world.tick;
  loadout.state.corgiReady = tick + actionTicks(def.cooldown);
  world.systems.combat!.effects.create(
    {
      id: -tick - 1,
      sourceId: 1,
      side: loadout.state.selectedSide,
      def,
      combo: 0,
      inPlace: false,
      aim: { x: 1, z: 0 },
      aimPoint: null,
      started: tick,
      activeAt: tick,
      recoveryAt: tick,
      endsAt: tick,
      resolved: true,
      hit: new Set(),
    },
    companion.transform,
    companion.id,
  );
}
