import { levelPackage } from '../level/levelRegistry';
import { byWeaponKey } from '../../data/weaponSlots';
import { catalog } from '../../data/actions/catalog';
import { type LevelId } from '../level/level';
import type { SimWorld } from '../root/SimWorld';

/** A level's rack weapon set, ordered by number key: its start racks plus its authored pickups (the HUD's fixed slots);
 *  undefined for anything that is not a level. */
export function levelRackWeapons(level: LevelId | null | undefined): readonly string[] | undefined {
  const campaign = levelPackage(level)?.campaign;
  return campaign && byWeaponKey([...campaign.startRack.LEFT, ...campaign.startRack.RIGHT, ...(campaign.rackPickups ?? [])]);
}

/** Apply an arsenal grant/removal before the mission captures its checkpoint. */
export function transactArsenal(world: SimWorld, add: string[], remove: string[]): void {
  if (
    [...add, ...remove].some(id => !catalog[id]) ||
    add.some(id => remove.includes(id)) ||
    remove.some(id => catalog[id]?.requiredArsenal)
  )
    throw new Error('Invalid arsenal transaction');
  const save = world.systems.progression?.campaign;
  if (!save || !world.systems.combat) throw new Error('Arsenal transaction needs campaign progression and combat');
  const resetGrant = world.level?.campaign.rackResetGrant,
    cureHangar = !!resetGrant && add.includes(resetGrant),
    acquired = add.filter(id => !save.ownedActions.includes(id)),
    owned = [...new Set([...save.ownedActions.filter(id => !remove.includes(id)), ...add])],
    racks = structuredClone(save.racks),
    pkg = levelPackage(save.unlockedLevel);
  if (!pkg) throw new RangeError(`Invalid campaign level ${save.unlockedLevel}`);
  const size = pkg.campaign.rackSize;
  for (const side of ['LEFT', 'RIGHT'] as const)
    racks[side] = racks[side].filter(id => owned.includes(id) && (!cureHangar || catalog[id].category === 'ability' || add.includes(id)));
  for (const id of add) {
    const side = catalog[id].category === 'melee' ? 'LEFT' : 'RIGHT';
    if (!racks[side].includes(id)) racks[side] = [...racks[side], id].slice(-size);
  }
  for (const side of ['LEFT', 'RIGHT'] as const) if (!racks[side].length) racks[side] = ['weapon.fists'];
  Object.assign(save, { ownedActions: owned, racks });
  world.systems.combat.rackCapacity = Math.max(world.systems.combat.rackCapacity, size);
  world.systems.combat.setLoadout(racks.LEFT, racks.RIGHT);
  const equipped = add.at(-1);
  if (equipped) {
    const side = catalog[equipped].category === 'melee' ? 'LEFT' : 'RIGHT';
    world.systems.combat.runner.loadout.state.selectedSide = side;
    world.systems.combat.runner.loadout.state[side].index = racks[side].indexOf(equipped);
  }
  for (const actionId of acquired)
    world.events.emit({
      type: 'pickup.collected',
      tick: world.tick,
      sourceId: 1,
      pickupId: 0,
      side: catalog[actionId].category === 'melee' ? 'LEFT' : 'RIGHT',
      actionId,
      replaced: null,
    });
}
