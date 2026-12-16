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
import {
  belongsOffRoad,
  laneHit,
  lanesFor,
  laneShift,
  obstaclePolys,
  polysCut,
  shiftPlacement,
  type Pt,
} from '../../content/districts/laneClearance';
import { cureRoadLanes } from './streets';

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
  return clearDecorFromLanes(list);
}

/** Nothing but road objects stands on a lane (PO L10 6cfd8e02: a tree in the road, a scarecrow on the kerb): slide the piece off
 * sideways, or drop it when no clear spot is within 12 m. Decor is render-only, so the sim is untouched. Last step of the cure decor. */
export function clearDecorFromLanes(list: readonly Placement[]): Placement[] {
  const solids = list.filter(q => !/^(decal\.|veg\.)/.test(q.assetId)).map(q => ({ q, polys: obstaclePolys(q) }));
  return list.filter(p => {
    const lanes = lanesFor(p, cureRoadLanes);
    if (!belongsOffRoad(p) || !laneHit(obstaclePolys(p), lanes)) return true;
    const blocked = (moved: readonly (readonly Pt[])[]) =>
      solids.some(o => o.q !== p && o.polys.some(a => moved.some(b => polysCut(a, b))));
    const shift = laneShift(p, lanes, 0.5, blocked);
    if (shift) shiftPlacement(p, shift);
    return !!shift;
  });
}
