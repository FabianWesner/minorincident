import { levelPackage } from '../sim/missions/levelRegistry';
import type { DistrictId } from './districts/types';
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { Anchor, MissionDef } from '../sim/missions/types';
import type { LevelId } from '../sim/missions/level';

/** Campaign graph authoring, distinct from encounter tuning and bots owned by E19–E24: each level package builds its graph.
 * Coordinates come from loaded district GLB anchors; no duplicate placement coordinates. */
export function campaignMission(id: LevelId, resolve: (district: DistrictId, anchor: string) => Anchor): MissionDef {
  return levelPackage(id)!.mission(resolve, null);
}
/** Missing loaded anchors are authoring errors, never silently replaced with coordinates. */
export function resolveCampaignMission(id: LevelId, world: DistrictWorld): MissionDef {
  return levelPackage(id)!.mission((district, name) => {
    const d = world.districts.find(d => d.id === district),
      a = d?.layout.anchors[name];
    if (!d || !a) throw new Error(`Missing mission anchor: ${district}/${name}`);
    return {
      x: a.position[0] + d.origin[0],
      z: a.position[2] + d.origin[1],
      radius: 2,
      yaw: a.yaw,
      ...(a.position[1] ? { y: a.position[1] } : {}),
    };
  }, world);
}
