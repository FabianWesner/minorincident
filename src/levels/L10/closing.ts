import { l10PursuitOf } from './services';
import type { SimWorld } from '../../sim/root/SimWorld';
import { finale } from './data/finale';
import type { EntitySnapshot } from '../../sim/world/types';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';

type Point = { x: number; z: number };
/** Each tread of the platform stair: how much deeper and higher than the last. */
const tread = { runM: 0.35, riseM: 0.25 };
/** Where the console itself stands: two metres west of its operator anchor. */
export function consoleProp(world: SimWorld): Point | undefined {
  const anchors = world.systems.missions?.def.anchors,
    console = anchors?.['cure-console'];
  return anchors && console && (anchors['dispersal-origin'] ?? { x: console.x - finale.console.operator[0] * 2, z: console.z });
}
/** Named survivors stand a little apart, on the open apron in front of her. */
const slots = { mia: [4.2, 2.2], rosa: [5.4, -0.6], dale: [6.2, 2.8], okafor: [3.6, 4.2] } as const;
/** The courier sits on the dispersal platform steps at sunrise, the corgi's head on her knee.
 * Everything is relative to her seat at the stair foot, which faces east (+x, the sunrise and the open apron). */
export const l10Closing = {
  /** Root lift for the sit clip, so the pelvis rests on the lowest tread. */
  seatY: 0.22,
  /** Sim heading of the seated courier: down the stair, east towards the apron and the sunrise. */
  seatYaw: 0,
  seat(world: SimWorld): (Point & { y: number }) | undefined {
    // The platform stair comes from the finale prop layout: its anchors are not mission anchors.
    const origin = consoleProp(world);
    if (!origin) return undefined;
    const [fx, fz] = finale.platformStair.at,
      foot = { x: origin.x + fx - 0.1, z: origin.z + fz },
      mega = l10Closing.megaBody(world),
      // She sits higher when the great body lies at the foot of the stair.
      up = mega && dHypot(mega.x - foot.x, mega.z - foot.z) < 3.4 ? 3 : 0;
    return { x: foot.x - up * tread.runM, y: l10Closing.seatY + up * tread.riseM, z: foot.z };
  },
  /** Height of the stair under a point beside her. */
  stairAt(world: SimWorld, x: number): number {
    const origin = consoleProp(world);
    return origin ? Math.max(0, ((origin.x + finale.platformStair.at[0] + 0.38 - x) / tread.runM) * tread.riseM) : 0;
  },
  /** The corgi sits against her right shin, turned to her, chin at knee height. */
  corgi(seat: Point): { x: number; z: number; yaw: number } {
    return { x: seat.x + 0.75, z: seat.z + 0.85, yaw: Math.PI * 0.8 };
  },
  /** A low three-quarter view from the apron, sun behind the camera's left shoulder. */
  camera(
    console: Point,
    aspect: number,
    seat: Point & { y?: number } = { x: console.x - 1.7, z: console.z - 6 },
  ): { position: [number, number, number]; target: [number, number, number] } {
    const fit = Math.max(1, 16 / 9 / aspect),
      target: [number, number, number] = [seat.x + 1.6, 0.9 + (seat.y ?? l10Closing.seatY) - l10Closing.seatY, seat.z + 1.2];
    return { position: [target[0] + 7.5 * fit, 3.6 + 1.4 * fit, target[2] + 6.5 * fit], target };
  },
  /** Mega Alpha body, which the closing group must never stand in. */
  megaBody(world: SimWorld): Point | undefined {
    const id = l10PursuitOf(world)?.state.id,
      e = id ? world.entities.get(id) : undefined;
    return e && e.health.current <= 0 ? e.transform : undefined;
  },
};
/** The closing shot gathers the cured near her, clear of the battle's bodies: where this one should stand, from her seat. */
function markOf(world: SimWorld, e: EntitySnapshot, seat: Point, nearby: readonly number[]): readonly number[] | undefined {
  const mission = world.systems.missions,
    state = mission?.state;
  if (!state?.epilogue || state.counters['epilogue-ticks'] < 45 * 60 || e.health.current <= 0 || e.infected)
    return;
  const key = e.civilian?.survivor?.key,
    sam = e.id === state.actors['hangar-sam'] || e.civilian?.model?.startsWith('npc.sam');
  const console = mission!.def.anchors['cure-console'];
  let slot: readonly number[] | undefined = (key && slots[key as keyof typeof slots]) || (sam ? [3, -1.8] : undefined);
  if (
    !slot &&
    console &&
    state.cureFront?.affectedIds.includes(e.id) &&
    dHypot(e.transform.x - console.x, e.transform.z - console.z) < 22
  ) {
    const index = nearby.indexOf(e.id);
    // A loose arc on the apron, facing her; no grid.
    const angle = -1.75 + (index % 6) * 0.3 + (index >= 6 ? 0.15 : 0),
      radius = 6.5 + (index >= 6 ? 3 : 0) + (index % 2) * 0.8;
    if (index >= 0 && index < 12) slot = [dCos(angle) * radius, dSin(angle) * radius];
  }
  const { x, z } = e.transform;
  // Whoever has no mark keeps to where he stands, unless that is by the steps or before the lens.
  return slot ?? (!e.companion && inTheWay(seat, { x, z }) ? [x - seat.x, z - seat.z] : undefined);
}
/** The pictures of her on the steps are taken from nearer than this, and the last one along this way over the apron. */
const stepsM = 3.6;
const lensWay = { x: 0.76, z: 0.65, lengthM: 13, halfM: 2.1 };
function inTheWay(seat: Point, p: Point): boolean {
  const x = p.x - seat.x,
    z = p.z - seat.z,
    along = x * lensWay.x + z * lensWay.z;
  return dHypot(x, z) < stepsM || (along > 0 && along < lensWay.lengthM && Math.abs(z * lensWay.x - x * lensWay.z) < lensWay.halfM);
}
/** The place nearest to this mark that leaves her in sight, clear of the others and of the body of the Mega: round her to either side, then farther away. */
function besideThePicture(world: SimWorld, seat: Point, [dx, dz]: readonly number[], taken: readonly Point[]): Point {
  const mega = l10Closing.megaBody(world),
    bearing = dAtan2(dz, dx),
    from = Math.max(dHypot(dx, dz), stepsM);
  for (let out = 0; out < 12; out += 1.5)
    for (let i = 0; i < 24; i++) {
      const angle = bearing + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.13,
        p = { x: seat.x + (from + out) * dCos(angle), z: seat.z + (from + out) * dSin(angle) };
      // Behind her is the platform.
      if (p.x < seat.x + 0.4 || inTheWay(seat, p) || taken.some(o => dHypot(p.x - o.x, p.z - o.z) < 0.8) || (mega && dHypot(p.x - mega.x, p.z - mega.z) < 4.5)) continue;
      return p;
    }
  return { x: seat.x + dx, z: seat.z + dz };
}

function closingNearby(world: SimWorld, ids: readonly number[], console: Point): number[] {
  return ids.filter(id => {
    const person = world.entities.get(id);
    return !!person?.civilian && !person.civilian.pet && person.health.current > 0 &&
      dHypot(person.transform.x - console.x, person.transform.z - console.z) < 22;
  });
}

/** Prepare only actors who can occupy a closing slot, sharing the nearby-cast search across the frame. */
export function l10ClosingPoses(world: SimWorld): Map<number, EntitySnapshot['transform']> {
  const poses = new Map<number, EntitySnapshot['transform']>();
  const mission = world.systems.missions, state = mission?.state, console = mission?.def.anchors['cure-console'];
  if (!state?.epilogue || state.counters['epilogue-ticks'] < 45 * 60 || !console) return poses;
  const nearby = closingNearby(world, state.cureFront?.affectedIds ?? [], console);
  const candidates = new Set(nearby.slice(0, 12));
  const seat = l10Closing.seat(world), taken: Point[] = [];
  if (!seat) return poses;
  for (const entity of world.entities.iterate()) {
    const key = entity.civilian?.survivor?.key;
    if (entity.civilian && inTheWay(seat, entity.transform)) candidates.add(entity.id);
    if ((key && key in slots) || entity.id === state.actors['hangar-sam'] || entity.civilian?.model?.startsWith('npc.sam'))
      candidates.add(entity.id);
  }
  for (const id of candidates) {
    const entity = world.entities.get(id), mark = entity && markOf(world, entity, seat, nearby);
    if (!entity || !mark) continue;
    const at = besideThePicture(world, seat, mark, taken);
    taken.push(at);
    poses.set(id, { ...entity.transform, ...at, y: 0.7, yaw: -dAtan2(seat.z - at.z, seat.x - at.x) });
  }
  return poses;
}
