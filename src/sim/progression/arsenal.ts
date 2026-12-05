import { levelPackage } from '../level/levelRegistry';
import { byWeaponKey } from '../../data/weaponSlots';

/** A level's rack weapon set, ordered by number key: its start racks plus its authored pickups (the HUD's fixed slots);
 *  undefined for anything that is not a level. */
export function levelRackWeapons(level: string | null | undefined): readonly string[] | undefined {
  const campaign = levelPackage(level)?.campaign;
  return campaign && byWeaponKey([...campaign.startRack.LEFT, ...campaign.startRack.RIGHT, ...(campaign.rackPickups ?? [])]);
}
