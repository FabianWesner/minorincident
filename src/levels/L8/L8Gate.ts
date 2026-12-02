import { isSanctuaryHeavy } from './data/gate';
import { actionTraits } from '../../data/actions/catalog';
import { transactArsenal } from '../../sim/progression/arsenal';
import { restoreSelectedAction } from '../../sim/progression/selection';
import type { CampaignSave } from '../../sim/progression/Campaign';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Mission } from '../../sim/missions/Mission';

/** Ticks between the soldier's line and the HUD line that names what was handed over. */
export const gateToastDelay = 4 * 60;

/**
 * L8 beat 1: at the gate a soldier collects the heavy weapons. Returns the removed ids. Runs before the 'sanctuary'
 * checkpoint is captured, so a retry or continue never gives the weapon back.
 */
export function surrenderHeavyWeapons(w: SimWorld, mission: Mission): string[] {
  const loadout = w.entities.get(1)?.weapons;
  const carried = [
    ...new Set([
      ...(loadout?.LEFT.rack.map(s => s.id) ?? []),
      ...(loadout?.RIGHT.rack.map(s => s.id) ?? []),
      ...(w.systems.progression?.campaign?.ownedActions ?? []),
    ]),
  ].filter(isSanctuaryHeavy);
  mission.radio('L8.gate-soldier');
  if (!carried.length) return [];
  if (w.systems.progression?.campaign) {
    const save = w.systems.progression.campaign;
    transactArsenal(w, [], carried);
    save.selectedAction = restoreSelectedAction(w.systems.combat!.runner.loadout, save);
  } else if (w.systems.combat && loadout) {
    const keep = (side: 'LEFT' | 'RIGHT') => loadout[side].rack.map(s => s.id).filter(id => !isSanctuaryHeavy(id));
    const left = keep('LEFT'),
      right = keep('RIGHT');
    w.systems.combat.setLoadout(left.length ? left : ['weapon.fists'], right.length ? right : ['weapon.kick']);
  }
  return carried;
}

/** The sanctuary gate takes heavy weapons for good (the hangar issues them again): out of the racks, ownership and selection
 *  of the save the level hands over (`campaign.handedOver`). */
export function dropSanctuaryHeavy(save: CampaignSave): void {
  const keep = (ids: string[], fallback: string) => {
    const kept = ids.filter(id => !isSanctuaryHeavy(id));
    return kept.length ? kept : [fallback];
  };
  save.ownedActions = save.ownedActions.filter(id => !isSanctuaryHeavy(id));
  save.racks = { LEFT: keep(save.racks.LEFT, 'weapon.fists'), RIGHT: keep(save.racks.RIGHT, 'weapon.kick') };
  if (save.selectedAction && isSanctuaryHeavy(save.selectedAction))
    save.selectedAction = save.racks.RIGHT.find(id => !actionTraits(id)?.kick) ?? save.racks.LEFT[0];
}
