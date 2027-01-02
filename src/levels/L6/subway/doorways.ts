/**
 * Every infected of the metro comes on foot through an opening one sees: the two service doors in the back wall of the hall, and
 * the six hatches in the walls of the tunnel. Nobody comes into being on the floor, and nobody looks at the picture to decide it.
 * Functions of the LevelSixSubway controller.
 */
import { comeThrough, doorId, doorSwingTicks, walkResidents } from '../../../sim/outbreak/HouseEmergence';
import type { EntitySnapshot } from '../../../sim/world/types';
import { l6, l6Doors } from '../data';
import type { LevelSixSubway } from '../LevelSixSubway';
import type { L6State } from '../state';

type Doorway = NonNullable<L6State['doorways']>[number];

/** The faces the openings stand in: the back wall of the hall, and the frame of a hatch. */
const hall = { face: -17.55, width: 2.2, abreast: 0.5, speedMs: 4.2 },
  hatch = { face: 3.35, width: 1.4, abreast: 0, speedMs: 2.8 };
/** How far behind the opening each begins, and the ticks the one in front has before the next follows him. */
const insideM = 1.1,
  gapTicks = 36,
  /** The next one stands so far behind him. */ rowM = 1,
  /** From the opening to where he goes his own way. */ outM = 1.3,
  /** So near to the leaf he is still in the frame. */ frameM = 0.5;

export const isHall = (door: number) => door < 2;

function opening(controller: LevelSixSubway, door: number): Doorway {
  const ways = (controller.s.doorways ??= {}),
    made = ways[door];
  if (made) return made;
  const { x, z: authored } = l6Doors[door],
    from = isHall(door) ? hall : hatch,
    side = !isHall(door) && authored > l6.tunnel.z ? -1 : 1,
    z = isHall(door) ? hall.face : l6.tunnel.z - side * hatch.face;
  const sz = z + side * outM;
  return (ways[door] = {
    queuePendingResidents: true,
    door: 0,
    house: `l6-door-${door}`,
    x,
    z,
    nx: 0,
    nz: side,
    width: from.width,
    floor: [],
    sx: x,
    sz,
    route: [],
    ox: x,
    oz: sz,
    next: 0,
    ids: [],
    speedMs: from.speedMs,
  });
}

/** Where the one who comes through this door steps onto the floor (a clear place, for his making). */
export function doorstep(controller: LevelSixSubway, door: number) {
  const way = opening(controller, door);
  return controller.snap({ x: way.sx, z: way.sz });
}

/** He stands behind the door and comes out, after those who wait there already. */
export function throughDoor(controller: LevelSixSubway, door: number, e: EntitySnapshot): void {
  const way = opening(controller, door),
    { tick } = controller.w,
    abreast = isHall(door) ? hall.abreast : hatch.abreast,
    lateral = abreast * (way.ids.length % 2 ? 1 : -1),
    // The first has to wait for the door, and the others for him.
    // One row in each lane: behind the last one who is there.
    last = Math.max(
      insideM - rowM,
      ...(way.walking ?? [])
        .filter(w => (w.lane ?? 0) * lateral >= 0)
        .map(w => (way.z - (controller.w.entities.get(w.id)?.transform.z ?? way.z)) * way.nz),
    ),
    inside = last + rowM,
    out = Math.max((controller.w.doors.opened.get(doorId(way))?.at ?? tick) + doorSwingTicks, tick, way.next),
    startAt = Math.max(tick, out - Math.round(((inside - insideM) * 60) / way.speedMs!));
  comeThrough(controller.w, way, e, tick, { inside, lateral, startAt });
  e.doorLane!.dark = true;
  way.next = out + gapTicks;
  way.openAt ??= tick;
  const entry = controller.s.entries?.find(row => row.door === door);
  if (entry) entry.openAt ??= tick;
}

/** Behind a shut hatch the whole row waits, each as far behind the one before him as he was, until it breaks. */
function holdInside(controller: LevelSixSubway, way: Doorway): void {
  const { tick, entities } = controller.w;
  for (const walker of way.walking!) {
    const at = entities.get(walker.id)?.transform;
    if (at && walker.leg < 0 && (at.z - way.z) * way.nz < 0) walker.startAt = Math.max(tick, walker.startAt ?? 0) + 1;
  }
  way.next = Math.max(tick, way.next) + 1;
}

/** Somebody is in the frame: it cannot be shut on him. */
export function inFrame(controller: LevelSixSubway, door: number): boolean {
  const way = controller.s.doorways?.[door];
  return !!way?.walking?.some(walker => {
    const at = controller.w.entities.get(walker.id)?.transform;
    return !!at && Math.abs((at.z - way.z) * way.nz) < frameM;
  });
}

/** Those on their way through, one tick. */
export function doorWalks(controller: LevelSixSubway): void {
  const { doorways } = controller.s;
  if (!doorways) return;
  for (const door of Object.keys(doorways)) {
    const way = doorways[+door];
    if (!way.walking?.length) continue;
    if (controller.s.entries?.some(e => e.door === +door && e.closedAt && !e.brokenAt)) holdInside(controller, way);
    walkResidents(controller.w, way, controller.w.tick);
    // Whoever has not had his turn stands where he is; on his own he would stroll along behind the wall.
    for (const { id, startAt } of way.walking) {
      const body = startAt && startAt > controller.w.tick && controller.w.entities.get(id)?.combat;
      if (body) body.staggerUntil = Math.max(body.staggerUntil, controller.w.tick + 2);
    }
  }
}

/** After a restart a door stands open only if somebody had come through it by then. */
export function shutDoors(controller: LevelSixSubway): void {
  for (const door of l6Doors.keys())
    if (!controller.s.doorways?.[door]) controller.w.doors.opened.delete(doorId({ door: 0, house: `l6-door-${door}` }));
}
