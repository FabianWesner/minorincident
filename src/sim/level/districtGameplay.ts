/** Resolve shared and level-authored district gameplay through the installed level packages. */
import { districtGameplay } from '../../content/districts/index';
import type { DistrictGameplay, DistrictId } from '../../content/districts/types';
import { levelPackages } from './levelRegistry';

export function gameplayForDistrict(id: DistrictId): DistrictGameplay {
  const gameplay = districtGameplay[id] ?? levelPackages().find(level => level.districtGameplay?.id === id)?.districtGameplay;
  if (!gameplay) throw new Error(`No gameplay registered for district ${id}`);
  return gameplay;
}
