import { dAtan2, dHypot } from '../../core/deterministicMath';
import { ticks } from '../../core/maths';
import { buildingDoors, doorSwingS, doorwayOf } from '../../data/buildingDoors';
import { sendOut } from '../../sim/npc/walkOut';
import type { SimWorld } from '../../sim/root/SimWorld';
import { wreckDoorway, type L5Survivor } from './data';
import type { EntitySnapshot } from '../../sim/world/types';

type Point = { x: number; z: number };
/** They hurry to whoever called them, and run where it is far. */
const paceMs = 2.2,
  runMs = 3.4,
  /** Down out of a wreck nobody hurries. */
  climbMs = 1.5;

/** The front door of the building somebody hides in, if it opens. */
function doorOf(world: SimWorld, hide: Point, out: Point) {
  let best = 9,
    way: ReturnType<typeof doorwayOf> = null,
    sill = 0;
  for (const d of world.systems.districts?.districts ?? [])
    for (const p of d.decay.placements) {
      const w = doorwayOf(p, d.origin);
      if (!w) continue;
      // Between him and the street.
      const far = dHypot(w.door.x - hide.x, w.door.z - hide.z) + dHypot(w.door.x - out.x, w.door.z - out.z);
      if (far >= best) continue;
      best = far;
      way = w;
      sill = buildingDoors[p.assetId].sill ?? 0;
    }
  return way && { way, sill };
}
/** Straight ahead into a way that begins at `from`. */
function heading(from: Point, to: Point) {
  const x = to.x - from.x,
    z = to.z - from.z,
    d = dHypot(x, z) || 1;
  return { nx: x / d, nz: z / d };
}
/** A survivor leaves his hiding place on his own feet: down from the door of the wreck he sat in, `round` the house from its back, or through its front door. */
export function comeOut(world: SimWorld, e: EntitySnapshot, hide: Point, out: Point, { round, past = [], door: wreck }: Pick<L5Survivor, 'round' | 'door' | 'past'>): void {
  const { tick } = world;
  if (wreck) {
    const door = wreckDoorway(wreck),
      { nx, nz } = door,
      [from, to] = wreck.steps;
    world.doors.open(`l5-${e.id}`, door, tick);
    Object.assign(e.transform, { x: door.x - nx * wreck.inside, z: door.z - nz * wreck.inside, yaw: -dAtan2(nz, nx) });
    sendOut(
      world,
      e,
      { ...door, half: wreck.half, depth: 0.7, inside: wreck.inside + 0.5 },
      {
        at: tick + ticks(doorSwingS),
        path: [{ x: door.x + nx * wreck.clear, z: door.z + nz * wreck.clear }, ...past.slice(0, -1).map(([x, z]) => ({ x, z })), out],
        speed: climbMs,
        floor: wreck.floor,
        steps: to - from,
        foot: to,
      },
    );
    // Nobody sees him before the door is open.
    e.hidden = true;
    return;
  }
  if (round) {
    const [from, ...path] = [...round.map(([x, z]) => ({ x, z })), out];
    Object.assign(e.transform, from);
    sendOut(world, e, { ...from, ...heading(from, path[0]), half: 0.5, depth: 0 }, { at: tick, path, speed: runMs });
    return;
  }
  const door = doorOf(world, hide, out);
  if (!door) throw new Error(`Nothing to come out of at ${hide.x}, ${hide.z}`);
  const { way } = door,
    { x: nx, z: nz } = way.out;
  world.doors.open(`l5-${e.id}`, { ...way.door, nx, nz }, tick);
  Object.assign(e.transform, way.inside);
  e.transform.yaw = -dAtan2(nz, nx);
  const step = { x: way.door.x + nx * way.apron, z: way.door.z + nz * way.apron };
  sendOut(
    world,
    e,
    { ...way.door, nx, nz, half: way.width / 2, depth: way.apron, inside: 3 },
    { at: tick + ticks(doorSwingS), path: [step, out], speed: paceMs, floor: door.sill },
  );
}
