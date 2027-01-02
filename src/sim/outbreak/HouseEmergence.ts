import { ticksCeil } from '../../core/maths';
import { dAtan2, dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { DistrictLayout } from '../../content/districts/types';
import { buildingDoors, doorwayOf } from '../../data/buildingDoors';
import type { PedestrianOptions } from './Outbreak';
import { actorRadius } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';
/** Courier distance at which a scripted walker stops its route and reacts (PO 2026-11-20). */
export const SCRIPTED_WALKER_NOTICE_M = 9;

/**
 * Residents coming out of a house's front door (beat 9, PO rule 2026-10-07: "10 ... come out of the house ... No
 * random spawns"; PO P1 10-08: "a zombie spawning out of nowhere"). Each resident is placed inside the house behind
 * the door, the door swings open (SimWorld.doors.open; DistrictView draws the authored leaf open) and stays open, and the
 * resident stumbles out over the threshold, across the porch and down its steps to the path, where the normal infected
 * AI takes over. Nobody ever appears on the yard or the pavement. Shared by LevelOneOutbreak and Scene Lab (`emerge`),
 * so the lab scene runs the game's own emergence.
 */
interface HouseDoor {
  /** Refuge-door number at this house's gate (the house is also a flee refuge), 0 when it has none. */
  door: number;
  /** The house placement id. */
  house: string;
  /** Threshold point: the middle of the door opening at floor level (x, z). */
  x: number;
  z: number;
  /** Outward unit normal of the door. */
  nx: number;
  nz: number;
  /** Pending emergence waits inside until the solid admission is available. */
  queuePendingResidents?: true;
  /** Clear authored door aperture (older saved emergence state may omit it). */
  width?: number;
  /** Porch floor along the walk out: [until metres past the threshold, floor height], ground (0) beyond the last. */
  floor: [number, number][];
  /** Walkable doorstep on the path in front of the porch steps. */
  sx: number;
  sz: number;
  /** Then on along the front path through the gate to these points (when the yard path is a dead end for the AI). */
  route: [number, number][];
  /** Where the AI takes over: the last route point, else the doorstep. */
  ox: number;
  oz: number;
}
export interface HouseEmergence extends HouseDoor {
  /** Tent aisles must finish the authored walk before ordinary AI takes over. */
  strictRoute?: boolean;
  /** Long service approaches hand off only after the last authored leg. */
  finishRoute?: boolean;
  /** Tick of the next resident; `ids` the residents out (or on their way out) so far. */
  next: number;
  ids: number[];
  /** Walk-out pace (m/s), default `emergeSpeedMs` (a stumble); the lab staff burst out running. */
  speedMs?: number;
  /** Residents still on their scripted walk out of the door: release timeout tick, and the route leg (-1 = porch). */
  walking?: {
    id: number;
    until: number;
    leg: number;
    lane?: number;
    startAt?: number;
    branchAt?: number;
    route?: [number, number][];
    lastX?: number;
    lastZ?: number;
    stall?: number;
  }[];
}
type LayoutDoor = Omit<HouseDoor, 'sx' | 'sz' | 'route' | 'ox' | 'oz'> & {
  depth: number;
  width: number;
  gate: { x: number; z: number };
};
/** Scripted pace out of the door (a stumble, slower than the AI run), metres per second. */
export const emergeSpeedMs = 1.25;
/** Spawn depth behind the threshold: the resident is inside, out of sight, while the door swings (0.45 s). */
const emergeInsideM = 0.9;
/** So long the leaves take to swing open (DistrictView: doorSwingS 0.4 s, eased); nobody steps into the doorway before. */
export const doorSwingTicks = 27;

/**
 * Every door infected can come out of in a district layout (world metres; `origin` is the district origin): any placement
 * whose asset has `emerge` door data in src/data/buildingDoors.ts (today `bld.house-a` and `bld.clinic-annex`). `assets`
 * narrows the kinds (beat 9 uses houses only).
 */
export function layoutHouseDoors(
  layout: DistrictLayout,
  origin: [number, number] = [0, 0],
  anchors?: Record<string, { x: number; z: number }>,
  assets?: (assetId: string) => boolean,
): LayoutDoor[] {
  const refuges = Object.entries(anchors ?? {})
    .filter(([k]) => k.startsWith('refuge-door-'))
    .map(([k, a]) => ({ n: Number(k.slice(12)), x: a.x, z: a.z }));
  const out: LayoutDoor[] = [];
  for (const p of layout.placements) {
    const def = buildingDoors[p.assetId];
    if (!def?.emerge || (assets && !assets(p.assetId))) continue;
    const way = doorwayOf(p, origin)!,
      n = way.out,
      scale = p.scale[0],
      depth = (def.apron - def.x) * scale;
    const sx = way.centre.x + n.x * depth,
      sz = way.centre.z + n.z * depth;
    // The refuge point sits on the pavement at this building's gate, on the line of the door path.
    const gate = refuges
      .filter(r => dHypot(r.x - sx, r.z - sz) < 8 && Math.abs((r.x - sx) * n.z - (r.z - sz) * n.x) < 0.5)
      .sort((a, b) => dHypot(a.x - sx, a.z - sz) - dHypot(b.x - sx, b.z - sz))[0];
    const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
    out.push({
      door: gate?.n ?? 0,
      house: p.id,
      queuePendingResidents: def.queuePendingResidents,
      x: r6(way.centre.x),
      z: r6(way.centre.z),
      nx: r6(n.x),
      nz: r6(n.z),
      floor: def.emerge.floor.map(([m, y]) => [m * scale, y]),
      depth,
      width: way.width,
      // Without the anchors (Scene Lab crops): layout.py puts the refuge point 1 m out from the door path point.
      gate: gate ? { x: gate.x, z: gate.z } : { x: r6(sx + n.x), z: r6(sz + n.z) },
    });
  }
  return out;
}

/**
 * The way out for the AI: the doorstep on the door path just in front of the porch steps, and, when the AI cannot
 * path from there to `goal` (fenced front yards are closed nav pockets; a kerb lamp can block the gate on the 4-way
 * grid), on through the gate to the nearest connected pavement point. Null when there is no way out.
 */
export function doorExit(
  world: SimWorld,
  door: LayoutDoor,
  goal: { x: number; z: number },
): Pick<HouseDoor, 'sx' | 'sz' | 'route' | 'ox' | 'oz'> | null {
  const nav = world.systems.infected?.nav;
  if (!nav) return null;
  const to = nav.nearestCell(goal.x, goal.z);
  // One-off searches when the house opens: a door 20 m from the goal needs more than a per-tick AI budget.
  const connected = (x: number, z: number) => {
    const cell = nav.nearestCell(x, z);
    return cell >= 0 && to >= 0 && nav.path(cell, to, [], 1_000_000);
  };
  let step: { x: number; z: number } | null = null;
  for (let d = door.depth; d <= door.depth + 1.2 && !step; d += 0.2) {
    const x = door.x + door.nx * d,
      z = door.z + door.nz * d;
    if (nav.clear(x, z, 0.3)) step = { x, z };
  }
  if (!step) return null;
  if (connected(step.x, step.z)) return { sx: step.x, sz: step.z, route: [], ox: step.x, oz: step.z };
  // Through the gate (the refuge point on the pavement), then the nearest connected clear point within 2.5 m of it.
  const route: [number, number][] = [[door.gate.x, door.gate.z]];
  let best: [number, number] | null = null,
    bestD = Infinity;
  for (let dz = -2.5; dz <= 2.5; dz += 0.25)
    for (let dx = -2.5; dx <= 2.5; dx += 0.25) {
      const x = door.gate.x + dx,
        z = door.gate.z + dz,
        d = dHypot(dx, dz);
      // Out on the street side of the gate only (never back into the yard).
      if (d >= bestD || (x - door.gate.x) * door.nx + (z - door.gate.z) * door.nz < -0.1 || !nav.clear(x, z, 0.35) || !connected(x, z))
        continue;
      best = [x, z];
      bestD = d;
    }
  if (!best) return null;
  route.push(best);
  return { sx: step.x, sz: step.z, route, ox: best[0], oz: best[1] };
}

/** World id of a house door for SimWorld.doors.open / `gate.changed` (the refuge-door number, as before; else the house). */
export const doorId = (door: Pick<HouseDoor, 'door' | 'house'>) => (door.door ? `door-${door.door}` : `door-${door.house}`);

/** Floor height `s` metres past the threshold (inside: the porch/hall floor), eased over 10 cm at each tread edge. */
function floorAt(door: Pick<HouseDoor, 'floor'>, s: number): number {
  const f = door.floor;
  if (!f.length) return 0;
  let y = f[0][1];
  for (let i = 0; i < f.length; i++) {
    const next = i + 1 < f.length ? f[i + 1][1] : 0,
      edge = f[i][0];
    if (s >= edge + 0.05) y = next;
    else if (s > edge - 0.05) {
      y = f[i][1] + ((next - f[i][1]) * (s - edge + 0.05)) / 0.1;
      break;
    } else break;
  }
  return y;
}

/**
 * One resident steps out: spawned inside behind the threshold, turned (same pipeline as the technician), facing out,
 * AI held until the doorstep. The door opens with the first resident and stays open. Returns the entity id.
 */
export function emergeResident(
  world: SimWorld,
  house: HouseEmergence,
  tick: number,
  opts: { archetype?: string; look?: PedestrianOptions; inside?: number; lateral?: number; tier?: 'frail' | 'average' | 'athletic' } = {},
): number {
  const outbreak = world.systems.npcs?.civilians.outbreak;
  if (!outbreak && !opts.archetype) return 0;
  // Spawned on a clear nav cell (the spawn rule), then placed inside behind the door before anything is drawn.
  const nav = world.systems.infected?.nav,
    cell = nav ? nav.nearestCell(house.ox, house.oz, 0.35) : -1;
  const at = nav && cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : { x: house.ox, z: house.oz };
  const id = opts.archetype ? world.systems.infected!.spawn(opts.archetype, at) : outbreak!.spawnPedestrian(at, opts.look);
  const e = world.entities.get(id)!;
  if (!opts.archetype) outbreak!.turnNow(e, opts.tier);
  comeThrough(world, house, e, tick, opts);
  return id;
}

/** An infected that has just been made stands behind the door, and his scripted walk out of it begins (`startAt`: later). */
export function comeThrough(
  world: SimWorld,
  house: HouseEmergence,
  e: EntitySnapshot,
  tick: number,
  opts: { inside?: number; lateral?: number; startAt?: number } = {},
): void {
  place(world, house, e, -(opts.inside ?? emergeInsideM), opts.lateral ?? 0);
  e.transform.yaw = -dAtan2(house.nz, house.nx);
  let walk = (opts.inside ?? emergeInsideM) + dHypot(house.sx - house.x, house.sz - house.z),
    from: [number, number] = [house.sx, house.sz];
  for (const p of house.route) {
    walk += dHypot(p[0] - from[0], p[1] - from[1]);
    from = p;
  }
  walk /= house.speedMs ?? emergeSpeedMs;
  const startAt = opts.startAt && opts.startAt > tick ? opts.startAt : undefined,
    until = tick + ticksCeil(walk) + 60;
  // Stunned = no AI at all (updateHuman in ai/infected/humanBrain.ts); `emerging` = no body separation (it would snap the body onto
  // the nearest nav cell and reset its height): the scripted walk owns the body until the doorstep.
  if (e.combat) e.combat.staggerUntil = tick + 2;
  e.emerging = true;
  // The rear row starts behind the door seal. Give its whole walk the same bounded aperture ownership
  // as the technician's handover route, instead of pinning that row against the inside face forever.
  e.doorLane = {
    x: house.x,
    z: house.z,
    ox: house.nx,
    oz: house.nz,
    half: (house.width ?? 1.2) / 2,
    start: -(opts.inside ?? emergeInsideM) - actorRadius(e),
    end: dHypot(house.sx - house.x, house.sz - house.z) + 0.05,
  };
  world.solids.admit(e, 'house.emergence', 0, false);
  world.doors.open(doorId(house), { x: house.x, z: house.z, nx: house.nx, nz: house.nz }, tick);
  (house.walking ??= []).push({ id: e.id, until, leg: -1, ...(opts.lateral ? { lane: opts.lateral } : {}), ...(startAt ? { startAt } : {}) });
  house.ids.push(e.id);
}
/** On the door line `s` metres past the threshold (`lateral` metres to the side, + = right of the outward normal). */
function place(
  world: SimWorld,
  house: HouseDoor,
  e: { id: number; transform: { x: number; y: number; z: number } },
  s: number,
  lateral = 0,
): void {
  const p = e.transform;
  p.x = house.x + house.nx * s - house.nz * lateral;
  p.z = house.z + house.nz * s + house.nx * lateral;
  p.y = 0.7 + Math.max(floorAt(house, s), world.systems.districts?.groundHeight(p.x, p.z) ?? 0);
  world.spatial.set(e.id, p.x, p.z);
}

/**
 * Scripted walk out of the door, one tick: straight out along the door normal, over the threshold, across the porch and
 * down its treads to the doorstep, then along the route through the gate. Returns the ids that reached the end this
 * tick (the caller hands them to the AI).
 */
export function walkResidents(world: SimWorld, house: HouseEmergence, tick: number): number[] {
  const done: number[] = [],
    walking = house.walking ?? [],
    end = (house.sx - house.x) * house.nx + (house.sz - house.z) * house.nz,
    step = (house.speedMs ?? emergeSpeedMs) / 60;
  const opened = world.doors.opened.get(doorId(house)),
    swinging = !!opened && tick < opened.at + doorSwingTicks;
  for (let i = walking.length - 1; i >= 0; i--) {
    const w = walking[i],
      e = world.entities.get(w.id);
    // A downed resident may recover. Keep its door route owned until recovery,
    // so it cannot resume ordinary AI inside the tent aisle.
    if (house.strictRoute && e?.infected && e.health.current <= 0 && e.infected.recoverAt >= 0) {
      w.until++;
      continue;
    }
    if (!e?.infected || e.health.current <= 0) {
      if (e) {
        e.emerging = undefined;
        delete e.doorLane;
      }
      walking.splice(i, 1);
      continue;
    }
    if (tick < (w.startAt ?? 0)) {
      w.until++;
      continue;
    }
    const p = e.transform,
      before = house.strictRoute ? { ...e.transform } : undefined,
      beforeLeg = w.leg;
    const route = w.route ?? house.route;
    // PO 2026-11-20 (stair horde): "while they walk they don't react on my presence ... So I can just walk by".
    // A scripted walker already outside its door hands over to the AI once the courier comes close or it is hurt.
    if (w.leg >= 0 && !house.strictRoute && !e.pendingAdmission) {
      const courier = world.entities.get(1)?.transform;
      if ((courier && dHypot(courier.x - p.x, courier.z - p.z) <= SCRIPTED_WALKER_NOTICE_M) || e.health.current < e.health.max)
        w.leg = route.length;
    }
    if (swinging) {
      if (e.combat) e.combat.staggerUntil = Math.max(e.combat.staggerUntil ?? 0, tick + 2);
      w.until++;
      continue;
    }
    if (
      house.queuePendingResidents &&
      e.pendingAdmission &&
      !world.solids.admit(e, 'house.emergence.queue', 0, false)
    ) {
      // A crowded tunnel queues behind the seal. Walking a deferred, hidden
      // resident to the apron made it first appear outside the doorway.
      if (e.combat) e.combat.staggerUntil = tick + 2;
      w.until++;
      continue;
    }
    if (w.leg < 0) {
      const s = Math.min(end, (p.x - house.x) * house.nx + (p.z - house.z) * house.nz + step),
        lane = w.lane ?? 0;
      // Through the door in its lane (a double door takes two abreast), then onto the path line by the doorstep.
      place(world, house, e, s, s <= 0 ? lane : lane * Math.max(0, 1 - s / Math.max(0.5, end)));
      p.yaw = -dAtan2(house.nz, house.nx);
      if (w.branchAt !== undefined && s >= w.branchAt) w.leg = 0;
      else if (s >= end - 1e-6) w.leg = 0;
    } else if (w.leg < route.length) {
      if (walkRouteLeg(world, house, e, w, route, step)) continue;
    } else if (e.pendingAdmission && !world.solids.clear(p, actorRadius(e), e.id, false)) {
      // The authored route was baked for a pedestrian. A wider resident keeps
      // walking along its final leg until its whole footprint clears the gate.
      // Body congestion waits at that exit instead of skipping an encounter.
      const from = route.length > 1 ? route[route.length - 2] : [house.sx, house.sz];
      const last = route[route.length - 1];
      const dx = last ? last[0] - from[0] : house.nx,
        dz = last ? last[1] - from[1] : house.nz;
      const d = dHypot(dx, dz) || 1;
      p.x += (dx / d) * step;
      p.z += (dz / d) * step;
      p.y = 0.7 + (world.systems.districts?.groundHeight(p.x, p.z) ?? 0);
      world.spatial.set(e.id, p.x, p.z);
    }
    if (before && !world.solids.clear(p, actorRadius(e), e.id)) {
      Object.assign(p, before);
      w.leg = beforeLeg;
      w.until++;
      world.spatial.set(e.id, p.x, p.z);
      if (e.combat) e.combat.staggerUntil = tick + 2;
      continue;
    }
    if (e.combat) e.combat.staggerUntil = Math.max(e.combat.staggerUntil ?? 0, tick + 2);
    // Released at the end of the walk only, never inside the house (the AI would snap the body onto the nearest nav cell).
    const outside = (p.x - house.x) * house.nx + (p.z - house.z) * house.nz > 0;
    if (w.leg >= route.length || (!house.strictRoute && !house.finishRoute && outside && tick >= w.until)) {
      if (house.strictRoute && !world.solids.admit(e, 'house.exit', 0, false)) continue;
      if (!e.pendingAdmission && !house.strictRoute) clearDoorWall(world, house, e, w.leg < 0 ? end : -Infinity);
      if (e.pendingAdmission) {
        const radius = actorRadius(e);
        // A queued resident has finished walking. Body congestion at this one
        // endpoint must not hide the whole queue indefinitely. Use the normal
        // bounded admission search once geometry clears: the blocking body may
        // be larger than this resident. Admission stays connected
        // to this side of the doorway and retains every encounter.
        const range = world.solids.clear(p, radius, e.id, false) ? 4 : 0;
        if (!world.solids.admit(e, 'house.exit', range, false)) continue;
      }
      walking.splice(i, 1);
      e.emerging = undefined;
      delete e.doorLane;
      if (e.combat) e.combat.staggerUntil = tick;
      done.push(w.id);
    }
  }
  return done;
}

/** One step along the authored service route; a walker pinned for 1.5 s (finishRoute) hands over to the AI (true). */
function walkRouteLeg(
  world: SimWorld,
  house: HouseEmergence,
  e: EntitySnapshot,
  w: NonNullable<HouseEmergence['walking']>[number],
  route: HouseEmergence['route'],
  step: number,
): boolean {
  const p = e.transform;
  // A scripted service route is baked on the bare layout. A body that props, fallen fence panels or another walker pin
  // for 1.5 s hands over to the AI, whose nav routes around the obstacle (a flamingo-pen panel knocked onto the north
  // service route held the zebra carrier at (-11, -27) for the whole fight).
  const [tx, tz] = route[w.leg];
  if (house.finishRoute) {
    // Crowd separation can move a walker sideways without advancing the
    // route. Measure progress toward this waypoint, not total movement.
    if (w.lastX !== undefined && dHypot(tx - w.lastX, tz - w.lastZ!) - dHypot(tx - p.x, tz - p.z) < step * 0.25)
      w.stall = (w.stall ?? 0) + 1;
    else w.stall = 0;
    w.lastX = p.x;
    w.lastZ = p.z;
    if (w.stall >= 90) {
      w.leg = route.length;
      w.until++;
      return true;
    }
  }
  const dx = tx - p.x,
    dz = tz - p.z,
    d = dHypot(dx, dz),
    m = Math.min(step, d);
  if (d > 1e-6) {
    p.x += (dx / d) * m;
    p.z += (dz / d) * m;
    p.yaw = -dAtan2(dz, dx);
  }
  p.y = 0.7 + (world.systems.districts?.groundHeight(p.x, p.z) ?? 0);
  world.spatial.set(e.id, p.x, p.z);
  // A shared service turn must accept a body-sized arrival: separation can keep two walkers circling its exact centre.
  if (d <= step || (house.finishRoute && d <= actorRadius(e) + 0.2)) w.leg++;
  return false;
}

/**
 * A timed-out resident pushed back into the aperture by a body on the doorstep only cleared the door wall through its
 * scripted lane exemption. Before that exemption ends, return it to the doorstep line (`end`, door-normal metres) and take
 * the nearest clear spot on the outside; with none, keep the existing release.
 */
function clearDoorWall(world: SimWorld, house: HouseEmergence, e: EntitySnapshot, end: number): void {
  const p = e.transform,
    radius = actorRadius(e),
    lane = e.doorLane;
  delete e.doorLane;
  if (!world.solids.clear(p, radius, e.id, false)) {
    const before = { ...p },
      s = (p.x - house.x) * house.nx + (p.z - house.z) * house.nz;
    if (s < end) place(world, house, e, end, (p.z - house.z) * house.nx - (p.x - house.x) * house.nz);
    if (!world.solids.clear(p, radius, e.id, false) || !world.solids.relocate(e, { ...p }, 'house.exit', 4, false)) {
      Object.assign(p, before);
      world.spatial.set(e.id, p.x, p.z);
    }
  }
  if (lane) e.doorLane = lane;
}
