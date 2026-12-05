import { convoyEvacueeSeed } from '../../../content/districts/fairhaven/camp';
/**
 * L4 convoy: the convoy and parked cars, boarding the player's bus, the evacuees, the ride to the plaza and the
 * arrival (park nav, convoy sound). Functions of the LevelFourWar controller (src/levels/L4/LevelFourWar.ts).
 */
import { seatHidden } from '../../../sim/vehicles/Boarding';
import { angleDelta } from '../../../core/MotionResponse';
import { l4, l4Cars, l4Crowd, l4RoutePose, l4ConvoyPose } from '../data';
import { emitEngine, stopEngine } from '../../../sim/vehicles/EngineSound';
import { spawnSetPiece } from '../../../sim/missions/kit/setPiece';
import type { Point } from '../../../sim/npc/types';
import type { CoverWall } from '../../../sim/combat/HitQuery';
import { ticks } from '../../../core/maths';
import { deriveStoryLock } from '../../../sim/level/worldFlags';
import { dCos, dSin } from '../../../core/deterministicMath';
import { type LevelFourWar, NAV_CONVOY } from '../LevelFourWar';
import { queueSchedule } from './population';
import { closeGate } from './perimeter';

export function spawnConvoy(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s;
  for (const [i, v] of l4.convoy.vehicles.entries()) {
    const p = l4RoutePose(war.route, war.stations.start[i]);
    s.convoyIds.push(spawnSetPiece(world, v.asset, { x: p.x, z: p.z, yaw: p.yaw }).id);
    s.convoyS.push(war.stations.start[i]);
  }
  board(war);
  spawnEvacuees(war);
}

export function playerBus(): number {
  return l4.convoy.vehicles.findIndex(v => v.player);
}

/** The courier rides as a passenger (hidden, no input) in the last bus, so she passes the army gate first and sees the whole convoy ahead. */
export function board(war: LevelFourWar): void {
  const { world } = war.mission,
    player = world.entities.get(1)!,
    s = war.s;
  s.seated = true;
  war.clearance.publish();
  player.hidden = true;
  world.physics.playerCollider!.setEnabled(false);
  world.systems.player!.locomotion.reset();
  deriveStoryLock(world);
  world.events.emit({
    type: 'vehicle.entered',
    tick: world.tick,
    sourceId: s.convoyIds[playerBus()],
    targetId: 1,
    role: 'passenger',
  });
  const t = world.entities.get(s.convoyIds[playerBus()])!.transform;
  carry(war, t.x, t.z);
  s.rideAt = world.tick;
  world.events.emit({ type: 'l4.convoyStarted', tick: world.tick });
}

export function spawnEvacuees(war: LevelFourWar): void {
  const o = war.outbreak(),
    s = war.s,
    n = l4.calm.evacuees;
  const slots = [...l4Crowd.queue.line1, ...l4Crowd.queue.line2, ...l4.calm.waiting];
  for (let i = 0; i < n; i++) {
    const at = war.snap(convoyEvacueeSeed.arrival, 0.35);
    const id = o.spawnPedestrian(at, { tier: convoyEvacueeSeed.tier, schedule: queueSchedule(war, slots[i % slots.length]) });
    const e = war.world.entities.get(id)!;
    // Inside the buses until they stop (hidden, parked at the bus, no routine).
    seatHidden(war.world, e);
    e.appearance!.origin = convoyEvacueeSeed.origin;
    s.evacueeIds.push(id);
    war.world.solids.clearance.setPassenger(id, s.convoyIds[playerBus()]);
  }
}

export function spawnCars(war: LevelFourWar): void {
  const v = war.world.systems.vehicles;
  if (!v) return;
  for (const c of l4Cars) {
    const id = v.spawn(c.def, { x: c.at[0], z: c.at[1] }, c.yaw);
    war.s.carIds.push(id);
    v.cars.get(id)!.noEnterUntil = Number.MAX_SAFE_INTEGER;
  }
}

// ---------------------------------------------------------------------------------------------------------- the ride
/** Seated courier and corgi ride with the bus (hidden, no input). */
export function carry(war: LevelFourWar, x: number, z: number): void {
  const { world } = war.mission,
    player = world.entities.get(1)!;
  if (war.s.seated) {
    player.transform.x = x;
    player.transform.z = z;
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, x, z);
  }
  for (const e of world.entities.iterate())
    if (e.companion) {
      e.hidden = true;
      e.transform.x = x;
      e.transform.z = z;
      world.spatial.delete(e.id);
    }
  for (const id of war.s.evacueeIds) {
    const e = world.entities.get(id);
    if (e?.hidden) {
      e.transform.x = x;
      e.transform.z = z;
    }
  }
}

export function ride(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    c = l4.convoy,
    travel = war.stations.travel,
    done = s.convoyS[0] - war.stations.start[0];
  const remaining = travel - done;
  let target: number = c.speedMs;
  // Stop with margin (80 % of the braking limit): the speed follows the curve down to a crawl, never into a dead stop at the end of the route.
  target = Math.min(target, Math.sqrt(2 * c.brakeMs2 * 0.8 * Math.max(0, remaining)));
  // Slow for the corner any vehicle is on or about to enter (all five share one speed, so the column keeps its shape).
  for (const at of s.convoyS)
    for (let d = 0; d <= 14; d += 1) {
      const limit = l4RoutePose(war.route, at + d).limit;
      if (limit < Infinity && s.convoyV * s.convoyV - limit * limit <= 2 * c.brakeMs2 * Math.max(0, d - 1)) continue;
      target = Math.min(target, limit);
    }
  if (remaining > 0.02) target = Math.max(target, 0.12);
  war.clearance.constrain();
  target = Math.min(target, war.clearance.speedLimit());
  s.convoyV += Math.max(-c.brakeMs2 / 60, Math.min(c.accelMs2 / 60, target - s.convoyV));
  let step = Math.min(remaining, s.convoyV / 60);
  const poses = s.convoyS.map((at, i) => {
    const p = l4ConvoyPose(war.route, at + step, i, war.stations.end[i]),
      t = world.entities.get(s.convoyIds[i])!.transform;
    const d = angleDelta(t.yaw, p.yaw);
    return { x: p.x, y: t.y, z: p.z, yaw: t.yaw + d * 0.2 };
  });
  if (!war.clearance.canAdvance(poses)) {
    step = 0;
    s.convoyV = 0;
  } else
    for (let i = 0; i < s.convoyS.length; i++) {
      s.convoyS[i] += step;
      Object.assign(world.entities.get(s.convoyIds[i])!.transform, poses[i]);
    }
  const bus = world.entities.get(s.convoyIds[playerBus()])!;
  carry(war, bus.transform.x, bus.transform.z);
  if (remaining - step < 0.02 && s.convoyV < 0.15) arrive(war);
}

/** Engines of the convoy: all five drive, the courier's bus is muffled; they idle for a few seconds after the stop, then are switched off. */
export function convoySound(war: LevelFourWar, tick: number): void {
  const { world } = war.mission,
    s = war.s,
    idleTicks = ticks(6);
  if (tick % 6 !== 0 || !s.convoyIds.length) return;
  if (s.phase === 'convoy') for (const [i, id] of s.convoyIds.entries()) emitEngine(world, id, s.convoyV, i === playerBus());
  else if (s.phase === 'plaza' && tick < s.arrivedAt + idleTicks) for (const id of s.convoyIds) emitEngine(world, id, 0);
  else if (s.arrivedAt && tick >= s.arrivedAt + idleTicks && tick < s.arrivedAt + idleTicks + 6)
    for (const id of s.convoyIds) stopEngine(world, id);
}

export function parkNav(war: LevelFourWar, blocked: boolean): void {
  const { world } = war.mission,
    s = war.s;
  for (const [i, v] of l4.convoy.vehicles.entries()) {
    const e = world.entities.get(s.convoyIds[i]);
    if (!e) continue;
    const c = Math.abs(dCos(e.transform.yaw)),
      n = Math.abs(dSin(e.transform.yaw));
    // NPC routes use a .35 m capsule. Add the remaining posed-body radius
    // plus vehicle clearance, so their paths agree with the rendered-hull guard.
    const margin = 0.85;
    const wall: CoverWall = {
      x: e.transform.x,
      y: 0.9,
      z: e.transform.z,
      halfX: (c * v.len + n * v.wid) / 2 + margin,
      halfY: 0.9,
      halfZ: (n * v.len + c * v.wid) / 2 + margin,
      playerHalfX: (c * v.len + n * v.wid) / 2 + 0.3,
      playerHalfZ: (n * v.len + c * v.wid) / 2 + 0.3,
    };
    world.solids.aliasBlocker(NAV_CONVOY + i, e.id);
    world.events.emit({ type: 'world.blocker.changed', tick: world.tick, id: NAV_CONVOY + i, blocked, wall });
  }
}

/** The bus stops: everybody out (the courier at the plaza end at once, evacuees at the doors), the loudspeaker welcome follows. */
export function arrive(war: LevelFourWar): void {
  const { world } = war.mission,
    tick = world.tick,
    s = war.s;
  if (s.phase !== 'convoy') return;
  s.phase = 'plaza';
  s.arrivedAt = tick;
  s.convoyV = 0;
  s.turnDueAt = 0;
  parkNav(war, true);
  // PO 10-13 ("Let the user exit the 1st bus which is ON the military area"): she steps off the side of the bus that faces the plaza.
  const bus = world.entities.get(s.convoyIds[playerBus()])!,
    player = world.entities.get(1)!,
    side = plazaSide(bus.transform);
  // At its rear corner: the follow camera looks from the south-east, so beside the middle of the bus she would stand behind it, unseen.
  const spec = l4.convoy.vehicles[playerBus()],
    off = spec.wid / 2 + 0.9,
    back = spec.len / 2 - 0.2,
    f = { x: dCos(bus.transform.yaw), z: -dSin(bus.transform.yaw) };
  const out = war.clearance.safePoint(
    war.snap({ x: bus.transform.x + side.x * off - f.x * back, z: bus.transform.z + side.z * off - f.z * back }, 0.45),
    0.9,
  );
  Object.assign(player.transform, { x: out.x, z: out.z });
  player.hidden = false;
  s.seated = false;
  world.solids.clearance.clearPassengers();
  world.solids.admit(player, 'l4.vehicle.exit');
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.physics.playerBody!.setNextKinematicTranslation(player.transform);
  world.physics.playerCollider!.setEnabled(true);
  world.systems.player!.locomotion.reset();
  Object.assign(world.previousPlayer!, player.transform);
  world.spatial.set(1, out.x, out.z);
  world.systems.player!.setCheckpoint(player.transform);
  deriveStoryLock(world);
  world.clearInput();
  world.events.emit({ type: 'vehicle.exited', tick, sourceId: s.convoyIds[playerBus()], targetId: 1, role: 'passenger' });
  // The corgi beside her, toward the camera (not behind her in the follow view).
  for (const e of world.entities.iterate())
    if (e.companion) {
      e.hidden = false;
      const p = war.clearance.safePoint(war.snap({ x: out.x + side.x * 0.9 - f.x * 1.2, z: out.z + side.z * 0.9 - f.z * 1.2 }, 0.4), 0.95);
      Object.assign(e.transform, p);
      world.solids.admit(e, 'l4.relocation');
    }
  // Evacuees step off both buses (on the plaza side, along the doors) and walk to the registration queue.
  const buses = l4.convoy.vehicles
    .map((v, i) => ({ v, i }))
    .filter(b => b.v.asset === 'veh.evac-bus')
    .map(b => world.entities.get(s.convoyIds[b.i])!.transform);
  for (const [k, id] of s.evacueeIds.entries()) {
    const e = world.entities.get(id);
    if (!e) continue;
    const b = buses[k % buses.length],
      n = plazaSide(b),
      f = { x: dCos(b.yaw), z: -dSin(b.yaw) },
      along = ((k % 5) - 2) * 1.4,
      w = 2.6 + (k % 2) * 0.6;
    const p = war.clearance.safePoint(war.snap({ x: b.x + n.x * w + f.x * along, z: b.z + n.z * w + f.z * along }, 0.4), 0.9);
    e.hidden = false;
    Object.assign(e.transform, p);
    world.solids.admit(e, 'l4.passenger.exit');
    e.civilian!.pauseUntil = 0;
  }
  war.clearance.parkRoutines();
  war.clearance.rememberUnloaded();
  if (!war.mission.state.states.arrived) war.mission.setState('arrived', true);
  closeGate(war);
  world.events.emit({ type: 'l4.convoyArrived', tick });
}

/** Unit normal of a parked vehicle toward the plaza centre (the side the courier and the evacuees step off). */
export function plazaSide(t: { x: number; z: number; yaw: number }): Point {
  const n = { x: dSin(t.yaw), z: dCos(t.yaw) },
    c = l4.map.centre,
    sign = (c.x - t.x) * n.x + (c.z - t.z) * n.z >= 0 ? 1 : -1;
  return { x: n.x * sign, z: n.z * sign };
}

/** Cheat/test completion of the ride: park the column at once. */
export function finishRide(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s;
  for (let i = 0; i < s.convoyS.length; i++) {
    s.convoyS[i] = war.stations.end[i];
    const p = l4ConvoyPose(war.route, s.convoyS[i], i, war.stations.end[i]),
      e = world.entities.get(s.convoyIds[i]);
    if (e) Object.assign(e.transform, { x: p.x, z: p.z, yaw: p.yaw });
  }
  s.convoyV = 0;
  arrive(war);
}
