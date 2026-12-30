/**
 * On foot into a vehicle: to its door, up the step and in, one behind the other. Whoever is on this way is led by it alone
 * (`Boarding` admits and seats him); he is gone from the picture when his whole body is inside.
 */
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { vehicleDoors, vehicleDoorTicks } from '../../data/vehicleDoors';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** A place on the way: `up` is the height of the soles over the ground there. */
export interface Tread {
  x: number;
  z: number;
  up: number;
}
/** Pace along the way, and the distance to the one ahead. */
const paceMs = 2.8,
  apartM = 0.65,
  turnPerTick = 0.16;

/** A place of a vehicle's own frame in the world. */
export function along(t: { x: number; z: number; yaw: number }, [x, up, z]: readonly [number, number, number]): Tread {
  const c = dCos(t.yaw),
    s = dSin(t.yaw);
  return { x: t.x + c * x + s * z, z: t.z - s * x + c * z, up };
}
/** The plane of a vehicle's door, where the steps begin, half a metre before their foot; its normal points outwards. */
export function doorPlane(archetype: string, t: { x: number; z: number; yaw: number }): { x: number; z: number; nx: number; nz: number } {
  const { way } = vehicleDoors[archetype],
    [ground, foot] = [way[0], way[1]].map(p => along(t, p)),
    d = dHypot(ground.x - foot.x, ground.z - foot.z),
    nx = (ground.x - foot.x) / d,
    nz = (ground.z - foot.z) / d;
  return { x: foot.x - nx * 0.5, z: foot.z - nz * 0.5, nx, nz };
}
/** The way through the door of vehicle `id` from `from`, round its corner if it is in between; null when it has no such door. */
export function wayIn(world: SimWorld, id: number, from: { x: number; z: number }): Tread[] | null {
  const vehicle = world.entities.get(id);
  return vehicle ? wayInto(vehicle.archetype, vehicle.transform, from) : null;
}
/** The same for a vehicle that only stands there as part of the place. */
export function wayInto(archetype: string, t: { x: number; z: number; yaw: number }, from: { x: number; z: number }): Tread[] | null {
  const door = vehicleDoors[archetype];
  if (!door) return null;
  const c = dCos(t.yaw),
    s = dSin(t.yaw),
    tread = (x: number, up: number, z: number) => along(t, [x, up, z]);
  const dx = from.x - t.x,
    dz = from.z - t.z,
    [x, z] = [c * dx - s * dz, s * dx + c * dz],
    [fx, , fz] = door.way[0];
  const way = door.way.map(([x, up, z]) => tread(x, up, z));
  if (crosses(x, z, fx, fz, door.hull)) {
    const rear = Math.abs(fx) > door.hull[0];
    // Round the nearest corner: along the side he stands at, or before its end.
    if (rear) way.unshift(tread(fx, 0, Math.abs(z) > door.hull[1] ? z : fz));
    else if (Math.abs(x) > door.hull[0]) way.unshift(tread(x, 0, fz));
    else way.unshift(tread(Math.sign(fx || 1) * (door.hull[0] + 0.5), 0, z), tread(Math.sign(fx || 1) * (door.hull[0] + 0.5), 0, fz));
  }
  return [{ x: from.x, z: from.z, up: 0 }, ...way];
}
/** Whether the straight line between two places touches the hull. */
function crosses(x0: number, z0: number, x1: number, z1: number, [hx, hz]: readonly [number, number]): boolean {
  let near = 0,
    far = 1;
  for (const [at, d, h] of [
    [x0, x1 - x0, hx + 0.2],
    [z0, z1 - z0, hz + 0.2],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(at) >= h) return false;
      continue;
    }
    const a = (-h - at) / d,
      b = (h - at) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near < far;
}
const span = (a: Tread, b: Tread) => dHypot(dHypot(b.x - a.x, b.z - a.z), b.up - a.up);
export const lengthOf = (way: readonly Tread[]): number => way.reduce((sum, p, i) => (i ? sum + span(way[i - 1], p) : 0), 0);

/**
 * One tick for everybody on the way: `gone` holds how far each has come. The one nearest to the door goes on, whoever comes
 * behind keeps his distance to him. The door opens as the first sets off (`gone[doorKey]`: how long it has), and until it is
 * open nobody goes where its leaves sweep. Returns those who are inside now.
 */
const doorKey = -1;
export function climbIn(
  world: SimWorld,
  all: readonly { e: EntitySnapshot; way: readonly Tread[] }[],
  gone: Record<number, number>,
): number[] {
  const inside: number[] = [];
  let ahead = -Infinity;
  if (all.length) gone[doorKey] = (gone[doorKey] ?? 0) + 1;
  else delete gone[doorKey];
  const left = all.map(o => ({ ...o, left: lengthOf(o.way) - (gone[o.e.id] ?? 0) })).sort((a, b) => a.left - b.left || a.e.id - b.e.id);
  for (const o of left) {
    // Before the door: the last four places of a way through one are its own (vehicleDoors.ts).
    const shut = o.way.length > 4 && gone[doorKey] < vehicleDoorTicks ? lengthOf(o.way.slice(-4)) : 0;
    const until = Math.max(0, ahead + apartM, o.left > shut ? shut : 0);
    const step = Math.max(0, Math.min(paceMs / 60, o.left - until));
    ahead = o.left - step;
    gone[o.e.id] = (gone[o.e.id] ?? 0) + step;
    place(world, o.e, o.way, gone[o.e.id], step > 0);
    if (ahead <= 1e-6) inside.push(o.e.id);
  }
  return inside;
}
function place(world: SimWorld, e: EntitySnapshot, way: readonly Tread[], at: number, turns: boolean): void {
  const t = e.transform;
  let i = 1,
    rest = at;
  for (; i < way.length - 1 && rest > span(way[i - 1], way[i]); i++) rest -= span(way[i - 1], way[i]);
  const a = way[i - 1],
    b = way[i],
    k = Math.min(1, rest / (span(a, b) || 1));
  t.x = a.x + (b.x - a.x) * k;
  t.z = a.z + (b.z - a.z) * k;
  t.y = (e.companion ? 0.3 : 0.7) + (world.systems.districts?.groundHeight(t.x, t.z) ?? 0) + a.up + (b.up - a.up) * k;
  // What he stands on, or the ground takes him back.
  if (e.civilian) e.civilian.floorY = t.y - 0.7;
  if (turns && dHypot(b.x - a.x, b.z - a.z) > 1e-6) {
    let off = -dAtan2(b.z - a.z, b.x - a.x) - t.yaw;
    while (off > Math.PI) off -= 2 * Math.PI;
    while (off < -Math.PI) off += 2 * Math.PI;
    t.yaw += Math.max(-turnPerTick, Math.min(turnPerTick, off));
  }
  world.spatial.set(e.id, t.x, t.z);
}
