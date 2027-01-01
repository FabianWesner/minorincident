import { buildingDoors, doorwayOf, doorSwingS } from '../../../data/buildingDoors';
import { dist, ticks } from '../../../core/maths';
import { infectedDef } from '../../../data/infected';
import { doorExit, doorId, emergeResident, walkResidents, type HouseEmergence } from '../../../sim/outbreak/HouseEmergence';
import type { LevelFourWar } from '../LevelFourWar';

/** The church faces the quartermaster. Its closed door can hide a runner
 * much nearer the fight than the far end of the west block. */
function church(war: LevelFourWar): HouseEmergence | undefined {
  for (const district of war.world.systems.districts?.districts ?? []) {
    const building = district.layout.placements.find(p => p.assetId === 'bld.church');
    if (!building) continue;
    const way = doorwayOf(building, district.origin)!;
    const door = {
      house: building.id,
      door: 0,
      ...way.centre,
      nx: way.out.x,
      nz: way.out.z,
      width: way.width,
      depth: way.apron,
      gate: way.door,
      floor: [[way.apron, buildingDoors[building.assetId].sill ?? 0]] as [number, number][],
    };
    const exit = doorExit(war.world, door, war.anchor('l4-quartermaster'));
    if (exit) return { ...door, ...exit, ids: [], next: 0 };
  }
}

/** Join the back of the file inside the nave. The whole file walks at the pace of its slowest member. */
export function churchArrival(war: LevelFourWar, kind: string): number {
  const way = war.s.churchDoor ??= church(war);
  const { world } = war;
  if (!way || world.tick < way.next || dist(way, world.entities.get(1)!.transform) < 10) return 0;
  // Measure back from the sill, leaving 1.2 m between bodies and keeping
  // the tail within the front seven metres of the church.
  let inside = 1.7;
  for (const { id } of way.walking ?? []) {
    const p = world.entities.get(id)?.transform;
    if (!p) continue; // gone since the line last walked
    inside = Math.max(inside, (way.x - p.x) * way.nx + (way.z - p.z) * way.nz + 1.2);
  }
  if (inside > 7) return 0;
  const speed = infectedDef(kind).speed;
  way.speedMs = way.walking?.length ? Math.min(way.speedMs ?? speed, speed) : speed;
  return emergeResident(world, way, world.tick, { archetype: kind, inside });
}

export function walkChurch(war: LevelFourWar): void {
  const way = war.s.churchDoor;
  if (!way?.walking?.length) return;
  const { world } = war;
  walkResidents(world, way, world.tick);
  if (!way.walking.length) {
    world.doors.close(doorId(way));
    way.next = world.tick + ticks(doorSwingS);
  }
}
