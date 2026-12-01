/**
 * Stair waypoints for height goals: the walkable-collider support index and `heightRouteWaypoint` (one tread at a
 * time). The infected steering itself (`steerHuman`, `seek`, the A* budget, stuck handling) lives in `sim/steering/route.ts`.
 */
import type { SimWorld } from '../../world/SimWorld';
import type { EntitySnapshot } from '../../world/types';

export type DistrictSet = NonNullable<SimWorld['districts']>;
export type WalkableCollider = DistrictSet['districts'][number]['decay']['colliders'][number];
export type HeightSupport = { district: DistrictSet['districts'][number]; collider: WalkableCollider; group: string };
export const heightSupportIndexes = new WeakMap<
  DistrictSet,
  { cells: Map<string, HeightSupport[]>; groups: Map<string, HeightSupport[]> }
>();
export function heightSupportIndex(districts: DistrictSet) {
  let index = heightSupportIndexes.get(districts);
  if (index) return index;
  const cells = new Map<string, HeightSupport[]>(),
    groups = new Map<string, HeightSupport[]>();
  for (const district of districts.districts)
    for (const collider of district.decay.colliders)
      if (collider.walkable) {
        const group = collider.id.replace(/\/geometry-\d+$/, ''),
          support = { district, collider, group };
        const list = groups.get(group);
        if (list) list.push(support);
        else groups.set(group, [support]);
        const a = collider.aabb,
          ox = district.origin[0],
          oz = district.origin[1];
        for (let x = Math.floor((a.min[0] + ox) / 4); x <= Math.floor((a.max[0] + ox) / 4); x++)
          for (let z = Math.floor((a.min[2] + oz) / 4); z <= Math.floor((a.max[2] + oz) / 4); z++) {
            const key = `${x},${z}`,
              bucket = cells.get(key);
            if (bucket) bucket.push(support);
            else cells.set(key, [support]);
          }
      }
  index = { cells, groups };
  heightSupportIndexes.set(districts, index);
  return index;
}
/** One support at a time, the way an actor can actually climb authored stair treads. */
export function heightRouteWaypoint(
  districts: NonNullable<SimWorld['districts']>,
  actor: EntitySnapshot,
  goal: { x: number; y?: number; z: number },
): { x: number; z: number } | undefined {
  if (goal.y === undefined) return undefined;
  const feet = actor.transform.y - 0.7,
    goalFeet = goal.y - 0.7,
    delta = goalFeet - feet;
  if (Math.abs(delta) <= 0.6) return undefined;
  const ascending = delta > 0,
    nextLimit = feet + Math.sign(delta) * 0.6;
  const index = heightSupportIndex(districts);
  const groupAt = (x: number, y: number, z: number): string | undefined => {
    let group: string | undefined;
    for (const support of index.cells.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) ?? []) {
      const { district, collider: c } = support,
        a = c.aabb;
      if (
        Math.abs(a.max[1] - y) <= 0.25 &&
        x - district.origin[0] >= a.min[0] &&
        x - district.origin[0] <= a.max[0] &&
        z - district.origin[1] >= a.min[2] &&
        z - district.origin[1] <= a.max[2]
      )
        group = support.group;
    }
    return group;
  };
  const targetGroup = groupAt(goal.x, goalFeet, goal.z),
    actorGroup = groupAt(actor.transform.x, feet, actor.transform.z);
  const findStep = (group?: string) => {
    let chosen: { x: number; z: number; height: number; distance: number } | undefined;
    for (const support of group ? (index.groups.get(group) ?? []) : []) {
      const { district, collider: c } = support,
        height = c.aabb.max[1];
      if (ascending ? height <= feet + 0.02 || height > nextLimit + 1e-6 : height >= feet - 0.02 || height < nextLimit - 1e-6) continue;
      const x = (c.aabb.min[0] + c.aabb.max[0]) / 2 + district.origin[0],
        z = (c.aabb.min[2] + c.aabb.max[2]) / 2 + district.origin[1];
      const distance = (x - actor.transform.x) ** 2 + (z - actor.transform.z) ** 2;
      if (
        !chosen ||
        (ascending ? height < chosen.height : height > chosen.height) ||
        (height === chosen.height && distance < chosen.distance)
      )
        chosen = { x, z, height, distance };
    }
    return chosen;
  };
  const chosen = findStep(targetGroup) ?? (actorGroup !== targetGroup ? findStep(actorGroup) : undefined);
  return chosen && { x: chosen.x, z: chosen.z };
}
