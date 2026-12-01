/**
 * Render-only decor of the cure district (D-CURE): the roadside belt, crossing stories, forecourts, farm, vignettes and the
 * southern field, each fitted round the pieces before it (src/sim/district/decor.ts).
 */
import type { DistrictId, Placement } from '../../content/districts/types';
import { clearFarmFromRoads, clearFarmFromSurfaces, cureFarmDecor, cureRoadsideFarmDecor, cureSouthernFieldDecor } from './farmLayout';
import { cureRoadsideBelt } from './roadsideBelt';
import { cureCrossingStories } from './crossingStories';
import { cureForecourtDecor } from './forecourts';
import { cureEvacuationLane, cureVignettes } from './vignettes';

/** The cure district's decor (undefined for any other district). */
export function cureDistrictDecor(district: DistrictId, placements: readonly Placement[]): Placement[] | undefined {
  if (district !== 'D-CURE') return undefined;
  // The belt keeps its exact pieces; the crossing stories (r9-l10pace) fit round it.
  const belt = cureRoadsideBelt(placements),
    stories = cureCrossingStories([...placements, ...belt]);
  const forecourts = cureForecourtDecor([...placements, ...belt, ...stories]);
  const farm = cureFarmDecor([...placements, ...belt, ...stories, ...forecourts]);
  const vignettes = cureVignettes([...placements, ...belt, ...stories, ...forecourts, ...farm]);
  const roadsideFarm = cureRoadsideFarmDecor([...placements, ...belt, ...stories, ...forecourts, ...farm, ...vignettes]);
  const list = clearFarmFromRoads([
    ...belt,
    ...stories,
    ...forecourts,
    ...clearFarmFromSurfaces(farm, cureEvacuationLane(vignettes)),
    ...roadsideFarm,
    ...vignettes,
    ...cureSouthernFieldDecor([...placements, ...belt, ...stories, ...forecourts, ...farm, ...vignettes]),
  ]);
  return list;
}
