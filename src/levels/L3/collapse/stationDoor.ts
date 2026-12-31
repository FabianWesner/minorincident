/**
 * The infected officers of the station attack come out of the station: through its open yard door, on foot, out of the dark
 * hall. Nobody comes into being on the pavement. Functions of the LevelThreeCollapse controller.
 */
import { campaignTuning } from '../../../data/campaignTuning';
import { dist } from '../../../core/maths';
import { doorExit, emergeResident, layoutHouseDoors, walkResidents, type HouseEmergence } from '../../../sim/outbreak/HouseEmergence';
import type { LevelThreeCollapse } from '../LevelThreeCollapse';

/** How far behind the sill each begins, metres (out of the light), and the ticks he has the doorway to himself. */
const insideM = 1.7,
  gapTicks = 72;

function door(controller: LevelThreeCollapse): HouseEmergence | undefined {
  const { s, world } = controller;
  if (s.stationDoor) return s.stationDoor;
  const post = controller.anchor('l3-squad-1');
  const [way] = (world.systems.districts?.districts ?? [])
    .flatMap(d => layoutHouseDoors(d.layout, d.origin, undefined, id => id === 'bld.police-station'))
    .sort((a, b) => dist(a, post) - dist(b, post));
  const exit = way && doorExit(world, way, post);
  if (!exit) return;
  const { door: refuge, house, x, z, nx, nz, floor, width } = way;
  return (s.stationDoor = {
    ...{ door: refuge, house, x, z, nx, nz, floor, width },
    ...exit,
    next: 0,
    ids: [],
    speedMs: campaignTuning.speedTiers.average.baseMs,
  });
}

/** One more officer steps out as soon as the one before him is through (0: not yet). */
export function outOfStation(controller: LevelThreeCollapse): number {
  const way = door(controller),
    { tick } = controller.world;
  if (!way || tick < way.next) return 0;
  const id = emergeResident(controller.world, way, tick, {
    inside: insideM,
    look: { role: 'officer', model: 'npc.police-officer', tint: '#2f4858' },
  });
  if (id) way.next = tick + gapTicks;
  return id;
}

/** Those on their way out, one tick. */
export function stationWalk(controller: LevelThreeCollapse): void {
  const way = controller.s.stationDoor;
  if (way?.walking?.length) walkResidents(controller.world, way, controller.world.tick);
}
