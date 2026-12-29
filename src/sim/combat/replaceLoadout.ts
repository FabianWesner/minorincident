import type { Combat } from './Combat';
import { action } from '../../data/actions/catalog';
import type { ActionDef } from '../../data/actions/schema';
import { Loadout } from './Loadout';
import { ActionRunner } from './ActionRunner';
/** Campaign-modified action definitions first, the catalogue otherwise (combat is its only user, kept below progression). */
function actionResolver(defs: Record<string, ActionDef> | null): (id: string) => ActionDef {
  return id => defs?.[id] ?? action(id);
}
/** Replace racks while retaining attack identity, companion readiness and charge policy. */
export function replaceLoadout(combat: Combat, left: string[], right: string[], sequence: number): void {
    const loadout = new Loadout(left, right, actionResolver(combat.actionDefinitions), combat.rackCapacity),
      infinite = combat.runner.infiniteCharges;
    if (combat.runner.loadout.state.corgiReady !== undefined) loadout.state.corgiReady = combat.runner.loadout.state.corgiReady;
    combat.runner = new ActionRunner(1, loadout, Math.max(combat.runner.lastAttackId, sequence));
    combat.runner.infiniteCharges = infinite;
}
