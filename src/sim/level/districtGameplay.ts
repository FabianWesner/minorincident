/** Resolve shared and level-authored district gameplay through the installed level packages. */
import { districtGameplay } from '../../content/districts/index';
import type { DistrictGameplay, DistrictId } from '../../content/districts/types';

export function gameplayForDistrict(id: DistrictId, levelGameplay?: DistrictGameplay): DistrictGameplay {
  const gameplay = districtGameplay[id] ?? (levelGameplay?.id === id ? levelGameplay : undefined);
  if (!gameplay) throw new Error(`No gameplay registered for district ${id}`);
  return gameplay;
}
