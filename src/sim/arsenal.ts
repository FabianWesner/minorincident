import { catalog } from '../data/actions/catalog';
import { levelAt } from './level/level';
import { levelPackage } from './level/levelRegistry';
import type { SimWorld } from './root/SimWorld';

/** Apply one grant/removal before the mission captures its checkpoint; no encounter side effects. */
export function transactArsenal(world: SimWorld, add: string[], remove: string[]): void {
  if ([...add, ...remove].some(id => !catalog[id]) || add.some(id => remove.includes(id)) || remove.some(id => catalog[id]?.requiredArsenal))
    throw new Error('Invalid arsenal transaction');
  const save = world.systems.progression?.campaign;
  if (!save || !world.systems.combat) throw new Error('Arsenal transaction needs campaign progression and combat');
  const resetGrant = world.level?.campaign.rackResetGrant,
    cureHangar = !!resetGrant && add.includes(resetGrant),
    acquired = add.filter(id => !save.ownedActions.includes(id)),
    owned = [...new Set([...save.ownedActions.filter(id => !remove.includes(id)), ...add])],
    racks = structuredClone(save.racks),
    pkg = levelPackage(levelAt(save.unlockedLevel));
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
    world.events.emit({ type: 'pickup.collected', tick: world.tick, sourceId: 1, pickupId: 0,
      side: catalog[actionId].category === 'melee' ? 'LEFT' : 'RIGHT', actionId, replaced: null });
}
