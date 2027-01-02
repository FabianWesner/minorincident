import { dAtan2, dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { actorRadius } from '../world/SolidRegistry';
import { actor, doorPatience } from '../world/actorContact';

/** A person on his way out of a building: from where he stood, through the open door, to the first spot outside. */
export interface WalkOut {
  /** Tick he sets off (the leaf has swung open by then). */
  at: number;
  /** Corners still to pass; the last one is outside. */
  path: { x: number; z: number }[];
  speed: number;
  /** Floor inside, up to the threshold; outside the ground counts. */
  floor?: number;
  /** Length of the steps down from it that end half a metre before the door (default: one sill, 30 cm). */
  steps?: number;
  /** Where those steps end, metres outside the door (default: half a metre before it). */
  foot?: number;
  /** Ticks he has stood behind somebody in the doorway. */
  held?: number;
  /** The other way: he goes in, and at the end of his way he is out of sight behind the door. */
  into?: true;
  /** Times he went a little further, because somebody stood where he was to be let go. */
  further?: number;
}
export interface OpenDoorway {
  x: number;
  z: number;
  /** Outward normal and half the clear width. */
  nx: number;
  nz: number;
  half: number;
  /** How far out the closed bake still reaches, his radius included (a stoop, a frame). */
  depth?: number;
  /** How far behind the door plane it reaches (default 1.2 m). */
  inside?: number;
}
/** A door that opens, seen by somebody who goes in: where he stops, and the floor there. */
export interface WayIn {
  door: OpenDoorway;
  to: { x: number; z: number };
  floor: number;
  speed: number;
}
const walking: ReadonlySet<string> = new Set(['calm', 'alarmed', 'flee', 'hide']);

/**
 * Whoever is inside a building comes out through its door instead of being set down in front of it. While he walks nothing
 * else moves him: walls and door seals of the closed bake do not count on his way, no infected takes him through the wall, and
 * his own routine begins outside.
 */
export function sendOut(world: SimWorld, e: EntitySnapshot, door: OpenDoorway, way: WalkOut): void {
  e.civilian!.walkOut = way;
  e.emerging = true;
  e.hidden = false;
  // Only the opening is his: beside it and beyond it the walls, the leaves and the posts count for him as for everybody.
  e.doorLane = { x: door.x, z: door.z, ox: door.nx, oz: door.nz, half: door.half, start: -(door.inside ?? 1.2), end: door.depth ?? 0.35 };
  settle(world, e, way);
}
/** Whoever takes refuge in a building walks in through its door instead of being gone in front of it. */
export function sendIn(world: SimWorld, e: EntitySnapshot, { door, to, floor, speed }: WayIn): void {
  sendOut(world, e, door, { at: world.tick, path: [{ x: door.x, z: door.z }, { ...to }], speed, floor, into: true });
}
/** Seconds the way takes when nobody stands in it. */
export function walkOutS(from: { x: number; z: number }, way: WalkOut): number {
  let last = from,
    far = 0;
  for (const p of way.path) {
    far += dHypot(p.x - last.x, p.z - last.z);
    last = p;
  }
  return far / way.speed;
}
function settle(world: SimWorld, e: EntitySnapshot, way: WalkOut): void {
  const t = e.transform,
    lane = e.doorLane!,
    ground = world.systems.districts?.groundHeight(t.x, t.z) ?? 0,
    out = (t.x - lane.x) * lane.ox + (t.z - lane.z) * lane.oz;
  // The sill is one step: 30 cm to come down from it.
  const [foot, run] = way.steps ? [way.foot ?? 0.5, way.steps] : [0.65, 0.3];
  t.y = 0.7 + Math.max(ground, (way.floor ?? 0) * Math.max(0, Math.min(1, (foot - out) / run)));
  // What he stands on, or the ground takes him back.
  if (t.y > ground + 0.701) e.civilian!.floorY = t.y - 0.7;
  else delete e.civilian!.floorY;
  world.spatial.set(e.id, t.x, t.z);
}
/** Somebody stands or walks right in front of him, as near as two can come to each other (over one who lies there he steps). */
function blocked(world: SimWorld, e: EntitySnapshot, dx: number, dz: number): boolean {
  let found = false;
  world.spatial.query({ x: e.transform.x, z: e.transform.z, r: actorRadius(e) * 2 + 0.05 }, [], false, id => {
    const o = world.entities.get(id);
    if (!o || o === e || !actor(o, world) || o.health.current <= 0 || o.civilian?.state === 'down') return;
    const x = o.transform.x - e.transform.x,
      z = o.transform.z - e.transform.z,
      d = dHypot(x, z);
    if (d > 0.05 && (x * dx + z * dz) / d > 0.6) found = true;
    return !found;
  });
  return found;
}
/** Asks as if his way out, with the freedom of the doorway and of the vehicle he came with, were over. */
function outside<T>(e: EntitySnapshot, ask: () => T): T {
  const { doorLane, passengerOf } = e,
    c = e.civilian!,
    way = c.walkOut;
  delete c.walkOut;
  delete e.doorLane;
  delete e.passengerOf;
  const answer = ask();
  if (way) c.walkOut = way;
  if (doorLane) e.doorLane = doorLane;
  if (passengerOf !== undefined) e.passengerOf = passengerOf;
  return answer;
}
/** He stands over somebody: over one who lies there, or beside whom he squeezes past. Those of a vehicle have their own rule (`goesFurther`). */
function overSomebody(world: SimWorld, e: EntitySnapshot): boolean {
  let over = false;
  if (e.passengerOf !== undefined) return over;
  world.spatial.query({ x: e.transform.x, z: e.transform.z, r: 1 }, [], false, id => {
    const o = world.entities.get(id);
    if (!o?.civilian || o === e || !actor(o, world)) return;
    over = dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < actorRadius(e) + actorRadius(o) - 0.05;
    return !over;
  });
  return over;
}
const clearOfWalls = (world: SimWorld, e: EntitySnapshot) => outside(e, () => world.solids.clear(e.transform, actorRadius(e), e.id, false));
/** Those of one vehicle pass through each other on its step, and over a body in the doorway he steps; let go while he touches somebody he would be thrown aside: he walks on to the next free spot. */
function goesFurther(world: SimWorld, e: EntitySnapshot, way: WalkOut): boolean {
  if (outside(e, () => world.solids.clear(e.transform, actorRadius(e), e.id))) return false;
  if (way.further && way.path.length) return true;
  if ((way.further ?? 0) >= 3) return false;
  const spot = outside(e, () => world.solids.find(e.transform, actorRadius(e), e.id, 3, false));
  if (!spot) return false;
  way.further = (way.further ?? 0) + 1;
  way.path = [{ x: spot.x, z: spot.z }];
  return true;
}
/** One tick of the way out; true while he is on it. */
export function stepWalkOut(world: SimWorld, e: EntitySnapshot): boolean {
  const c = e.civilian!,
    way = c.walkOut,
    lane = e.doorLane;
  if (!way || !lane) return false;
  const t = e.transform,
    out = (t.x - lane.x) * lane.ox + (t.z - lane.z) * lane.oz,
    alive = e.health.current > 0 && !e.infected;
  // Bitten, seized or knocked down he belongs to that; in the opening itself the walls let go of him until he is past them,
  // and over somebody who lies there neither is thrown aside.
  if (alive && !walking.has(c.state) && (!clearOfWalls(world, e) || overSomebody(world, e))) return false;
  // Over the sill he need not reach the end of his way: frightened, or with somebody in it, he goes where he can.
  const enough = !way.into && out > (way.steps ? 1.9 : 0.35) && (c.state !== 'calm' || (way.held ?? 0) >= 20) && clearOfWalls(world, e) && !overSomebody(world, e);
  if (alive && walking.has(c.state) && (!enough || goesFurther(world, e, way)) && way.path.length) {
    if (world.tick < way.at) return true;
    e.hidden = false;
    // Over the threshold, and off whoever lies there, he is among the others again: to be pushed, seen and seized.
    if (out > 0.1 && !way.into) {
      if (overSomebody(world, e)) e.emerging = true;
      else delete e.emerging;
    }
    const [to] = way.path,
      dx = to.x - t.x,
      dz = to.z - t.z,
      d = dHypot(dx, dz),
      m = Math.min(d, way.speed / 60);
    if (d > 1e-6) {
      if ((way.held ?? 0) < doorPatience && blocked(world, e, dx / d, dz / d)) {
        way.held = (way.held ?? 0) + 1;
        return true;
      }
      t.x += (dx / d) * m;
      t.z += (dz / d) * m;
      t.yaw = -dAtan2(dz, dx);
    }
    if (d <= m + 1e-6) way.path.shift();
    settle(world, e, way);
    if (way.path.length || (!way.into && goesFurther(world, e, way))) return true;
    if (way.into) {
      e.hidden = true;
      world.spatial.delete(e.id);
    }
  }
  delete c.walkOut;
  delete c.floorY;
  delete e.passengerOf;
  delete e.emerging;
  delete e.doorLane;
  return false;
}
