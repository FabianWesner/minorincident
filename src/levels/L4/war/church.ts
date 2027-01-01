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

/** One person at a time. Never start the next while the leaf is still open. */
export function churchArrival(war: LevelFourWar, kind: string): number {
  const way = war.s.churchDoor ??= church(war);
  const { world } = war;
  if (!way || way.walking?.length || world.tick < way.next || world.doors.opened.has(doorId(way))) return 0;
  if (dist(way, world.entities.get(1)!.transform) < 10) return 0;
  way.speedMs = infectedDef(kind).speed;
  return emergeResident(world, way, world.tick, { archetype: kind, inside: 1.7 });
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
