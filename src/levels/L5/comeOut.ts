import { dAtan2, dHypot } from '../../core/deterministicMath';
import { ticks } from '../../core/maths';
import { buildingDoors, doorSwingS, doorwayOf } from '../../data/buildingDoors';
import { sendOut } from '../../sim/npc/walkOut';
import type { SimWorld } from '../../sim/root/SimWorld';
import { actorRadius } from '../../sim/world/SolidRegistry';
import type { EntitySnapshot } from '../../sim/world/types';

type Point = { x: number; z: number };
/** They hurry to whoever called them, and run where it is far. */
const paceMs = 2.2,
  runMs = 3.4;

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
/** A survivor leaves his hiding place on his own feet: through the front door, `round` the house from its back, or from behind the wreck he sat in. */
export function comeOut(world: SimWorld, e: EntitySnapshot, hide: Point, out: Point, round?: readonly (readonly [number, number])[]): void {
  if (round) {
    const [from, ...path] = [...round.map(([x, z]) => ({ x, z })), out],
      d = dHypot(path[0].x - from.x, path[0].z - from.z);
    Object.assign(e.transform, from);
    sendOut(
      world,
      e,
      { ...from, nx: (path[0].x - from.x) / d, nz: (path[0].z - from.z) / d, half: 0.5, depth: 0 },
      { at: world.tick, path, speed: runMs },
    );
    return;
  }
  const door = doorOf(world, hide, out),
    { tick } = world;
  if (door) {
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
    return;
  }
  const dx = out.x - hide.x,
    dz = out.z - hide.z,
    d = dHypot(dx, dz) || 1,
    y = 0.7 + (world.systems.districts?.groundHeight(out.x, out.z) ?? 0);
  let s = d;
  while (s > 0.1 && world.solids.clear({ x: hide.x + (dx / d) * (s - 0.1), z: hide.z + (dz / d) * (s - 0.1), y }, actorRadius(e), e.id, false)) s -= 0.1;
  Object.assign(e.transform, { x: hide.x + (dx / d) * s, z: hide.z + (dz / d) * s });
  sendOut(world, e, { x: e.transform.x, z: e.transform.z, nx: dx / d, nz: dz / d, half: 0.5, depth: 0 }, { at: tick, path: [out], speed: paceMs });
}
