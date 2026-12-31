import { snapToClear } from '../../../core/findClear';
/**
 * L2 ride: crew boarding and seats, the axe pickup, boarding the truck, the route and the ride with its carried
 * bodies. Functions of the LevelTwoRescue controller.
 */
import { Boarding } from '../../../sim/vehicles/Boarding';
import { L2TruckDrive } from '../L2TruckDrive';
import { l2, l2TruckRoute, l2WeaponPickup } from '../data';
import { relocatePlayer } from '../../../sim/missions/kit/placement';
import type { Point } from '../../../sim/npc/types';
import { deriveStoryLock } from '../../../sim/level/worldFlags';
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { findClear } from '../../../core/findClear';
import { setTransition } from '../../../sim/vehicles/levelCommands';
import type { LevelTwoRescue } from '../LevelTwoRescue';
import { weaponKey } from '../../../data/weaponKeys';
import { actionTraits } from '../../../data/actions/catalog';

/** Engine 3's boarding (the one boarding service): the crew and then the corgi run to authored spots along the
 * camera-facing flank and climb into the cab one after another. Null before the alarm. */
export function crewBoarding(controller: LevelTwoRescue): Boarding | null {
  const s = controller.mission.state.l2;
  if (!s?.boarding) return null;
  if (!controller.boardingService) {
    const t = controller.world.entities.get(s.truckId)!.transform;
    controller.seats.clear();
    controller.boardingService = new Boarding(controller.world, {
      vehicleId: s.truckId,
      handover: 'hide',
      door: { x: t.x + dCos(t.yaw) * 2.1 + dSin(t.yaw) * 0.8, z: t.z - dSin(t.yaw) * 2.1 + dCos(t.yaw) * 0.8 },
      spots: e => {
        const index = s.crewIds.includes(e.id) ? s.crewIds.indexOf(e.id) : s.crewIds.length;
        if (!controller.seats.has(index)) controller.seats.set(index, { ...seatCrew(controller, index), vehicleId: s.truckId });
        return [controller.seats.get(index)!];
      },
      config: { admitRadiusM: 0.85, gapTicks: 24, approachMs: l2.calm.crewRunMs },
    });
  }
  return controller.boardingService.attach(s.boarding);
}

/** Boarding points along the camera-facing (+x) flank (crew) and the crew door (player): the boarding reads from the screen side. */
export function seatCrew(controller: LevelTwoRescue, i: number): Point {
  const t = controller.world.entities.get(controller.s.truckId)!.transform,
    side = 1,
    along = 1.1 - (i % 2) * 0.7;
  return snapToClear(
    controller.world.systems.infected!.nav,
    {
      x: t.x + dCos(t.yaw) * along + dSin(t.yaw) * side * (1.75 + Math.floor(i / 2) * 0.65),
      z: t.z - dSin(t.yaw) * along + dCos(t.yaw) * side * (1.75 + Math.floor(i / 2) * 0.65),
    },
    0.35,
  );
}

export function takeAxe(controller: LevelTwoRescue): void {
  const combat = controller.world.systems.combat;
  if (!combat || controller.s.axe) return;
  controller.s.axe = true;
  // One weapon per type (PO 2026-12-16): the axe replaces the bat on key 1 instead of hiding it behind a second press.
  const held = combat.runner.loadout.state.LEFT.rack.map(s => s.id);
  const replaced =
    held.find(id => id !== l2WeaponPickup && weaponKey(id) === weaponKey(l2WeaponPickup) && !actionTraits(id)?.bareHands) ?? null;
  const left = held.filter(id => id !== l2WeaponPickup && id !== 'weapon.kick' && weaponKey(id) !== weaponKey(l2WeaponPickup));
  const right = combat.runner.loadout.state.RIGHT.rack.map(s => s.id);
  combat.setLoadout([l2WeaponPickup, ...left].slice(0, Math.max(2, combat.rackCapacity)), right);
  combat.runner.loadout.state.selectedSide = 'LEFT';
  controller.world.events.emit({
    type: 'pickup.collected',
    tick: controller.world.tick,
    sourceId: 1,
    pickupId: 0,
    side: 'LEFT',
    actionId: l2WeaponPickup,
    replaced,
  });
}

export function board(controller: LevelTwoRescue): void {
  const { world } = controller.mission,
    player = world.entities.get(1)!,
    tick = world.tick;
  if (controller.s.seated || controller.s.phase !== 'alarm') return;
  // PO 2026-12-17 ("a guarantee that I get everything"): she leaves the station with the axe. The optional objective is still
  // cancelled (the result card lists it only when she took it herself); the rack axe is handed to her as the level's own grant.
  if (!controller.s.axe) {
    controller.mission.state.steps.axe.status = 'cancelled';
    takeAxe(controller);
    controller.mission.radio('L2.found-axe');
  }
  // Boarding needs her on foot: a courier who rode up on her bicycle steps off, the bike stays parked at the station.
  const bike = world.systems.vehicles?.bicycle;
  if (bike?.riding) bike.dismount(bike.entity!, player);
  if (world.systems.vehicles)
    setTransition(world.systems.vehicles, { carId: controller.s.truckId, kind: 'enter', tick, side: 1, from: { ...player.transform } });
  controller.s.seated = true;
  controller.s.boardingAt = tick;
  player.hidden = false;
  player.survivor!.scriptedClip = 'enter-car';
  player.survivor!.animationTick = tick;
  world.physics.playerCollider!.setEnabled(false);
  world.systems.player!.locomotion.reset();
  controller.mission.setState('boarded', true);
  deriveStoryLock(world);
  world.events.emit({ type: 'vehicle.entered', tick, sourceId: controller.s.truckId, targetId: 1, role: 'passenger' });
}

export function routeInfo(controller: LevelTwoRescue) {
  if (!controller.route) {
    const pts = l2TruckRoute.map(([x, z]) => ({ x, z })),
      cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dHypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    controller.route = { pts, cum, length: cum.at(-1)! };
  }
  return controller.route;
}

/** True within `m` metres of the truck route polyline. */
export function nearRoute(controller: LevelTwoRescue, p: Point, m = 5): boolean {
  const r = routeInfo(controller);
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1],
      b = r.pts[i],
      abx = b.x - a.x,
      abz = b.z - a.z,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / (abx * abx + abz * abz)));
    if (dHypot(p.x - a.x - abx * t, p.z - a.z - abz * t) < m) return true;
  }
  return false;
}

/** The nearest clear point at least 5 m from the route (the point itself when it already is). */
export function offRoute(controller: LevelTwoRescue, p: Point): Point {
  if (!nearRoute(controller, p)) return p;
  const nav = controller.world.systems.infected!.nav;
  return findClear(p, { from: 1, to: 14, step: 1 }, q => !nearRoute(controller, q) && nav.clear(q.x, q.z, 0.4)) ?? p;
}

/** The film opens on the engine at speed: the way out of the station lies behind it, and people already run from where it goes. */
export function depart(controller: LevelTwoRescue): void {
  const { world, s } = controller,
    { filmedFromM, runners } = l2.ride;
  const driver = (controller.driver ??= new L2TruckDrive(world, s));
  let from: number = filmedFromM;
  while (from > 0 && !driver.freeAt(from)) from -= 2;
  if (from > 0) driver.underWay(from);
  const strollers = [...world.entities.iterate()].filter(
    e => e.civilian?.state === 'calm' && !e.hidden && e.civilian.waypoints.length === 2 && !e.civilian.ally && !e.civilian.pet && e.civilian.adult !== false && !e.appearance?.handProp,
  );
  for (const [i, [x, z]] of runners.from.entries()) {
    const e = strollers[i],
      at = snapToClear(world.systems.infected!.nav, { x, z }, 0.4);
    if (!e) break;
    Object.assign(e.transform, { x: at.x, z: at.z, yaw: -Math.PI / 2 });
    world.spatial.set(e.id, at.x, at.z);
    e.civilian!.path.length = 0;
    e.civilian!.vehicleYield = { target: { x: at.x, z: runners.toZ }, until: world.tick + 600, speed: runners.ms };
  }
}

/** Continuous, right-lane curved motion shared with the isolated Scene Lab QA. */
export function ride(controller: LevelTwoRescue): void {
  const car = controller.world.systems.vehicles!.cars.get(controller.s.truckId);
  if (!car) return;
  controller.driver ??= new L2TruckDrive(controller.world, controller.s);
  const arrived = controller.driver.step(),
    t = car.entity.transform;
  carry(controller, t.x, t.z);
  if (arrived) controller.arrive();
}

/** Seated player, crew and corgi ride with the truck (hidden, no input). */
export function carry(controller: LevelTwoRescue, x: number, z: number): void {
  const { world } = controller.mission;
  if (controller.s.seated) {
    relocatePlayer(world, x, z);
  }
  for (const e of world.entities.iterate())
    if (e.hidden && e.passengerOf === controller.s.truckId && e.health.current > 0 && !e.infected) {
      e.transform.x = x;
      e.transform.z = z;
      world.spatial.delete(e.id);
    }
}
