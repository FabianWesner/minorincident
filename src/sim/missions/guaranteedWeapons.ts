import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { GuaranteedWeapon, MissionState } from './types';

/**
 * Route and story weapons a level guarantees (PO 2026-12-17, L10: "There must be a guarantee that I get everything and even keep
 * it after I died"). Each entry names the step by whose completion the courier must carry the weapon and, for a find on the
 * route, the x past which she has walked by it. A due weapon she does not carry is handed to her: the ground copy (or a fresh
 * one under her feet when its chunk never loaded) goes through `Pickups.deliver`, the same path as walking onto it, so the
 * checkpoint keeps it (keptPickups.ts) and no second copy stays on the ground. Her current weapon stays selected.
 * Levels whose grants always happen never reach the hand-over: the check only reads the racks.
 */
export function carries(player: EntitySnapshot | undefined, action: string): boolean {
  const w = player?.weapons;
  return !!w && (w.LEFT.rack.some(s => s.id === action) || w.RIGHT.rack.some(s => s.id === action));
}

/** The entry is due: its step is completed, or she stands past its find on the route. */
export function weaponDue(entry: GuaranteedWeapon, state: MissionState, player: EntitySnapshot): boolean {
  const step = state.steps[entry.by]?.status;
  return step === 'completed' || (entry.at === 'start' && step === 'active') || (entry.pastX !== undefined && player.transform.x >= entry.pastX);
}

/** Hands every due, missing weapon to the courier (with its line through `say`); returns the entries handed over this tick. */
export function guaranteeWeapons(
  world: SimWorld,
  def: { guaranteedWeapons?: GuaranteedWeapon[] },
  state: MissionState,
  say?: (line: string) => void,
): GuaranteedWeapon[] {
  const list = def.guaranteedWeapons;
  const player = world.entities.get(1);
  if (!list?.length || !player || player.health.current <= 0 || player.survivor?.diedAt != null || !world.systems.combat) return [];
  const handed: GuaranteedWeapon[] = [];
  for (const entry of list) {
    if (carries(player, entry.action) || !weaponDue(entry, state, player)) continue;
    if (!handOver(world, entry.action)) continue;
    handed.push(entry);
    if (entry.line) say?.(entry.line);
  }
  return handed;
}

function handOver(world: SimWorld, action: string): boolean {
  const combat = world.systems.combat!,
    player = world.entities.get(1)!;
  // The authored ground copy first, else a copy she dropped in a swap, else a new one under her feet.
  let id: number | undefined, dropped: number | undefined;
  for (const e of world.entities.iterate())
    if (e.pickup && 'actionId' in e.pickup && e.pickup.actionId === action && !e.pickup.survivorOnly) {
      if (!e.pickup.dropped) {
        id = e.id;
        break;
      }
      dropped ??= e.id;
    }
  id ??= dropped ?? combat.pickups.spawn(action, { x: player.transform.x, z: player.transform.z }, false, { retain: true });
  const runnerLoadout = combat.runner.loadout,
    loadout = runnerLoadout.state,
    side = loadout.selectedSide,
    index = loadout[side].index;
  // Unarmed (fists/kick, the unarmed slot index -1) she takes the new weapon in hand, as walking onto it does.
  const held = runnerLoadout.definition(runnerLoadout.current(side).id);
  const unarmed = index === -1 || !!held.bareHands || !!held.kick;
  if (!combat.pickups.deliver(id)) return false;
  if (unarmed) return true;
  loadout.selectedSide = side;
  loadout[side].index = index;
  return true;
}
