/**
 * L9 evacuation: disembarking, released passengers and walkers, truck boarding and spots, keeping the saved crew,
 * door reach and Rosa's corgi hug. Functions of the LevelNineDriving controller.
 */
import { Boarding, emptyBoarding, seatHidden, type BoardingSpot } from '../../../sim/vehicles/Boarding';
import { l9Course as cfg } from '../data';
import type { EntitySnapshot } from '../../../sim/world/types';
import { dist } from '../../../core/maths';
import { dAtan2, dSin, dCos, dHypot } from '../../../core/deterministicMath';
import { isHealthySurvivor } from '../../../sim/npc/types';
import { type LevelNineDriving, type L9DrivingState } from '../LevelNineDriving';
import { waiting } from './course';

export function evacuate(controller: LevelNineDriving): void {
  const w = controller.w,
    s = controller.state,
    p = controller.car.entity.transform;
  const inBay = p.x >= cfg.bay.x0 && p.x <= cfg.bay.x1 && Math.abs(p.z) <= cfg.bay.halfZ;
  // l9-evac-redesign: driving into the ring starts the hand-off at any speed (`holding` brakes the hull to a scripted stop, no hunting
  // for a stop speed); a stop anywhere else in the bay starts it too. The hatch opens for the countdown.
  if (
    s.evacuationAt === null &&
    (dist(p, cfg.evacuation) < cfg.evacuation.radius || (inBay && controller.car.physics.speed < 1)) &&
    w.systems.vehicles!.active === controller.car.entity.id
  ) {
    s.evacuationAt = w.tick;
    s.hatchOpen = false;
    controller.checkpoint('evac-point');
    controller.signal('evacuation-started');
  }
  if (s.evacuationAt === null) return;
  if (s.evacuationDone) {
    walkers(controller, w.tick - s.evacuationAt);
    return;
  }
  controller.evac.progress = Math.max(controller.evac.progress, w.tick - s.evacuationAt);
  for (const id of s.evacuated) if (!controller.evac.saved.includes(id)) controller.evac.saved.push(id);
  keepSaved(controller);
  const passengers = controller.car.entity.vehicle!.passengers ?? [];
  // Defence completion ends the clear-door wait; release the remaining passengers at the existing stagger.
  // A courier at the open hatch at or below half health ends the wait at once: with the crew inside, the pack bit her instead and
  // the W-only probe looped 12 deaths (each reloads evac-point and restarts the hold).
  const waited = w.tick - s.evacuationAt,
    courier = w.entities.get(1)!,
    hurt = courier.health.current <= courier.health.max * cfg.evacuation.releaseCourierHp;
  // A dense crowd can make every ordinary disembark slot fail its clearance
  // test. After the same ten-second grace window, stage a real stand-up/exit
  // animation to the nearest clear point beside the passenger door.
  if (waited >= cfg.evacuation.fallbackTicks) forceDisembark(controller, passengers);
  if (w.tick % 45 === 0 && (controller.doorThreats() === 0 || hurt || !waiting(controller))) {
    const next = passengers.find(
      p => p.id !== s.samId && isHealthySurvivor(w.entities.get(p.id)) && !w.entities.get(p.id)?.companion && p.phase === 'seated',
    );
    if (next && w.systems.vehicles!.disembarkPassenger(controller.car.entity.id, next.id)) s.evacuating.push(next.id);
  }
  walkers(controller, waited);
  const living = s.roster.filter(id => id !== s.samId && isHealthySurvivor(w.entities.get(id)));
  if (s.living !== undefined && living.length < s.living) {
    const gone = s.roster.find(
      id =>
        id !== s.samId &&
        !isHealthySurvivor(w.entities.get(id)) &&
        !s.evacuated.includes(id) &&
        w.entities.get(id)?.civilian?.survivor?.key !== s.lost?.key,
    );
    const key = w.entities.get(gone ?? -1)?.civilian?.survivor?.key ?? 'a survivor';
    s.lost = { key, at: w.tick };
    controller.signal('survivor-lost', gone);
  }
  s.living = living.length;
  const corgi = [...w.entities.iterate()].find(e => e.companion);
  const rosaWaiting = s.roster.some(id => {
    const e = w.entities.get(id);
    return isHealthySurvivor(e) && e.civilian?.survivor?.key === 'rosa' && !s.hugDone;
  });
  if (corgi && corgi.passengerOf === undefined && !rosaWaiting) {
    if (corgi.contactExempt !== undefined) {
      delete corgi.contactExempt;
      delete corgi.companion!.transitionUntil;
      corgi.transform.y = 0.3;
    }
    corgi.companion!.transitionUntil = w.tick + 2;
    const door = w.systems.vehicles!.passengerDoor(controller.car.entity.id);
    w.followers.move(corgi, door, 2.5, corgi.companion!, 0.15);
    w.systems.vehicles!.boardPassenger(controller.car.entity.id, corgi.id, doorReach(controller, corgi, door));
  }
  const dogAboard = !corgi || controller.car.entity.vehicle!.passengers?.some(p => p.id === corgi.id && p.phase === 'seated');
  const research = w.entities.get(s.samId);
  if (isHealthySurvivor(research) && research.passengerOf !== controller.car.entity.id) {
    w.followers.move(research, w.systems.vehicles!.passengerDoor(controller.car.entity.id), 3, research.civilian!, 0.2);
    w.systems.vehicles!.boardPassenger(
      controller.car.entity.id,
      research.id,
      doorReach(controller, research, w.systems.vehicles!.passengerDoor(controller.car.entity.id)),
    );
  }
  const researchAboard =
    !isHealthySurvivor(research) || controller.car.entity.vehicle!.passengers?.some(p => p.id === research.id && p.phase === 'seated');
  // l9-evac-redesign: the countdown is the whole hold. At zero the gate opens whatever happened: anyone still seated hands over to the
  // trucks through the APC's rear door, walkers finish their walk visibly (walkers()), and the corgi and Sam climb in at once.
  if (w.tick - s.evacuationAt >= cfg.evacuation.defendTicks) {
    if (!dogAboard || !researchAboard || living.some(id => !s.evacuated.includes(id))) release(controller, corgi);
    s.evacuationDone = true;
    s.boostUntil = w.tick + 420;
    controller.line(controller.researchAlive() ? 'L9.sam-stays' : 'L9.sam-stays.alone');
    controller.rebuild();
    controller.signal('evacuation-complete');
    // A bridge retry restarts on the authored bridge-start pose (safeBridgeStart), so the checkpoint records that pose.
    controller.checkpoint('bridge', { x: cfg.bridgeStart.x, z: cfg.bridgeStart.z });
  }
}

/** Countdown over: nobody holds the gate. Seated evacuees transfer to their truck, the corgi and Sam board the APC immediately. */
/** A dense crowd can fail every ordinary disembark slot: stage a real stand-up/exit to the nearest clear point beside the door. */
export function forceDisembark(
  controller: LevelNineDriving,
  passengers: NonNullable<NonNullable<EntitySnapshot['vehicle']>['passengers']>,
): void {
  const w = controller.w,
    s = controller.state;
  for (const id of s.roster) {
    const actor = w.entities.get(id);
    if (id === s.samId || !isHealthySurvivor(actor) || s.evacuated.includes(id)) continue;
    if (actor.passengerOf !== controller.car.entity.id) {
      if (actor.passengerOf !== undefined && s.trucks.includes(actor.passengerOf)) s.evacuated.push(id);
      else if (!s.evacuating.includes(id)) s.evacuating.push(id);
      continue;
    }
    const passenger = passengers.find(row => row.id === id);
    if (!passenger || passenger.phase !== 'seated') continue;
    const door = w.systems.vehicles!.passengerDoor(controller.car.entity.id),
      truck = s.trucks
        .map(tid => w.entities.get(tid)!)
        .reduce((best, candidate) =>
          dist(candidate.transform, actor.transform) < dist(best.transform, actor.transform) ? candidate : best,
        );
    const angle = dAtan2(truck.transform.z - door.z, truck.transform.x - door.x),
      offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, Math.PI];
    let exit: { x: number; z: number } | undefined;
    for (const radius of [1.6, 2.4, 3.2, 4.2])
      for (const offset of offsets) {
        const spot = { x: door.x + dCos(angle + offset) * radius, z: door.z + dSin(angle + offset) * radius };
        if (
          !exit &&
          w.systems.infected!.nav.clear(spot.x, spot.z, 0.5) &&
          w.solids.clear({ ...spot, y: actor.transform.y }, 0.35, id, false) &&
          ![...w.entities.iterate()].some(
            other =>
              other.id !== id &&
              !other.hidden &&
              other.health.current > 0 &&
              (other.civilian || other.survivor) &&
              dist(other.transform, spot) < 1.1,
          )
        )
          exit = spot;
      }
    if (!exit) continue;
    passenger.phase = 'exit';
    passenger.side = 1;
    passenger.started = w.tick;
    passenger.from = { ...actor.transform };
    passenger.to = { ...exit, y: actor.transform.y, yaw: controller.car.entity.transform.yaw };
    if (!s.evacuating.includes(id)) s.evacuating.push(id);
  }
}

export function release(controller: LevelNineDriving, corgi: EntitySnapshot | undefined): void {
  const w = controller.w,
    s = controller.state,
    car = controller.car,
    vehicle = car.entity.vehicle!;
  for (const id of s.roster) {
    const e = w.entities.get(id);
    if (id === s.samId || !isHealthySurvivor(e) || s.evacuated.includes(id) || e.passengerOf !== car.entity.id) continue;
    vehicle.passengers = (vehicle.passengers ?? []).filter(p => p.id !== id);
    toTruck(controller, e);
  }
  if (!s.hugDone) {
    s.hugDone = true;
    const rosa = s.roster.map(id => w.entities.get(id)).find(e => e?.civilian?.survivor?.key === 'rosa');
    if (rosa?.civilian?.story?.clip === 'npc-hug') rosa.civilian.story = null;
  }
  if (corgi && corgi.passengerOf === undefined) {
    delete corgi.contactExempt;
    delete corgi.companion!.transitionUntil;
    corgi.transform.y = 0.3;
    w.systems.vehicles!.boardPassenger(car.entity.id, corgi.id, Infinity);
  }
  const research = w.entities.get(s.samId);
  if (isHealthySurvivor(research) && research.passengerOf === undefined)
    w.systems.vehicles!.boardPassenger(car.entity.id, research.id, Infinity);
}

/** Evacuees on foot walk to the truck row and sit in (also after the gate opened: a late walker finishes visibly, never
 * teleports). A grabbed evacuee waits for its struggle. */
export function walkers(controller: LevelNineDriving, waited: number): void {
  const w = controller.w,
    s = controller.state,
    boarding = truckBoarding(controller);
  boarding.advance();
  for (const id of s.evacuating) {
    const e = w.entities.get(id);
    if (!isHealthySurvivor(e) || e.passengerOf || s.evacuated.includes(id) || e.civilian!.state === 'grabbed') continue;
    if (e.civilian?.survivor?.key === 'rosa' && !s.hugDone && !hugCorgi(controller, e)) continue;
    e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
    if (e.civilian!.survivor) e.civilian!.survivor!.mode = 'hidden';
    boarding.walk(e, { fallback: waited >= cfg.evacuation.fallbackTicks });
  }
}

/** The truck boarding (the one boarding service): spots beside the truck row per evacuee (its roster slot's spot, 5 m
 * back, then the far side of each truck: the bus can push the camp wreck or an APC can park in the boarding lane), the
 * walk round the closed gate's open end, the next spot after 1.5 s jammed, a 45-tick sit-down in place into the
 * nearest truck; from `fallbackTicks` a visible 7 m/s walk to the nearest spot with a route, admitted within 4 m. */
export function truckBoarding(controller: LevelNineDriving): Boarding {
  const e = cfg.evacuation;
  controller.boardingService ??= new Boarding(controller.w, {
    vehicleId: controller.state.trucks[0],
    handover: 'hide',
    clip: 'npc-sit-down',
    spots: member => truckSpots(controller, member),
    via: (member, spot) =>
      member.transform.x < cfg.gate.x + 1 && spot.x > cfg.gate.x && member.transform.z < 15 ? { x: cfg.gate.x - 3, z: 16 } : spot,
    onAboard: member => {
      controller.state.evacuated.push(member.id);
      controller.signal('survivor-evacuated', member.id);
      if (member.civilian?.survivor?.key === 'okafor') controller.line('L9.okafor');
    },
    config: {
      admitRadiusM: 0.85,
      gapTicks: 0,
      enterTicks: 45,
      approachMs: e.runMs,
      budget: 8000,
      farM: Infinity,
      jam: { mode: 'moved', ticks: 90, minM: 0.25, strikes: 1 },
      fallback: { ms: 7, admitM: 4, budget: 8000 },
    },
  });
  return controller.boardingService.attach((controller.state.walk ??= emptyBoarding()));
}

export function truckSpots(controller: LevelNineDriving, e: EntitySnapshot): BoardingSpot[] {
  const s = controller.state,
    ev = cfg.evacuation,
    slot = s.roster.filter(other => other !== s.samId).indexOf(e.id);
  const base = { x: ev.truckX + (slot % 3) * 9 + 2.5, z: ev.truckZ + 1 + Math.floor(slot / 3) * 1.1 };
  const spots = [
    base,
    { x: base.x - 5, z: base.z },
    ...[0, 1, 2].flatMap(i => [
      { x: ev.truckX + i * 9 + 2.5, z: ev.truckZ - 1.5 },
      { x: ev.truckX + i * 9 - 2.5, z: ev.truckZ - 1.5 },
    ]),
  ];
  const truck = (p: { x: number; z: number }) =>
    s.trucks.reduce((best, id) =>
      dist(controller.w.entities.get(id)!.transform, p) < dist(controller.w.entities.get(best)!.transform, p) ? id : best,
    );
  return spots.map(p => ({ ...p, vehicleId: truck(p) }));
}

/** A seated APC evacuee moves straight into its truck (slot by roster order). */
export function toTruck(controller: LevelNineDriving, e: EntitySnapshot): void {
  const s = controller.state,
    slot = s.roster.filter(other => other !== s.samId).indexOf(e.id);
  seatHidden(controller.w, e, s.trucks[Math.max(0, slot) % 3]);
  s.evacuated.push(e.id);
  s.evacuating = s.evacuating.filter(other => other !== e.id);
  controller.signal('survivor-evacuated', e.id);
}

export function keepSaved(controller: LevelNineDriving): void {
  const w = controller.w,
    s = controller.state;
  if (!controller.evac.reapply.length) return;
  const vehicle = controller.car.entity.vehicle!,
    seatedIds = new Set(controller.evac.reapply);
  controller.evac.reapply = [];
  for (const id of seatedIds) {
    const e = w.entities.get(id);
    if (!isHealthySurvivor(e) || s.evacuated.includes(id)) continue;
    vehicle.passengers = (vehicle.passengers ?? []).filter(p => p.id !== id);
    toTruck(controller, e);
  }
}

/**
 * A diagonally parked APC puts the passenger door inside the hull's nav margin, so a companion routed to it
 * halts on the nearest clear cell, 1.3 to 3 m out, just beyond the default 1.2 m / 0.7 m boarding radius, and the evacuation
 * never completes. A companion standing on the outer side of the door (farther from the hull centre than the door) within
 * 2 m may board; one beyond or across the hull may not.
 */
export function doorReach(controller: LevelNineDriving, e: EntitySnapshot, door: { x: number; z: number }): number | undefined {
  const c = controller.car.entity.transform;
  const outside = dHypot(e.transform.x - c.x, e.transform.z - c.z) >= dHypot(door.x - c.x, door.z - c.z);
  return outside ? 2 : undefined;
}

export function hugCorgi(controller: LevelNineDriving, rosa: EntitySnapshot): boolean {
  const w = controller.w,
    s = controller.state,
    corgi = [...w.entities.iterate()].find(e => e.companion);
  if (!corgi) {
    s.hugDone = true;
    return true;
  }
  // An unstarted goodbye cannot hold the evacuation after defence. Crowds
  // can keep the pair apart even when both positions are clear.
  // l9-evac-redesign: the goodbye is a quiet beat; with infected closing in she runs for the trucks instead.
  const pressed =
    s.hugAt === null &&
    w.systems.infected!.active.some(i => i.health.current > 0 && !i.hidden && dist(i.transform, rosa.transform) < cfg.evacuation.hugClearM);
  if (s.hugAt === null && s.evacuationAt !== null && (pressed || w.tick - s.evacuationAt >= cfg.evacuation.fallbackTicks)) {
    s.hugDone = true;
    rosa.civilian!.story = null;
    delete corgi.contactExempt;
    delete corgi.companion!.transitionUntil;
    return true;
  }
  // Rosa can already be beside the rear entry when the dog's exit ends.
  // Their shared embrace space must be exempt during disembarking too.
  corgi.contactExempt = rosa.id;
  if (corgi.passengerOf) {
    w.systems.vehicles!.disembarkPassenger(controller.car.entity.id, corgi.id);
    return false;
  }
  const p = controller.car.entity.transform,
    c = dCos(p.yaw),
    side = dSin(p.yaw),
    nav = w.systems.infected!.nav;
  const clear = (spot: NonNullable<L9DrivingState['hugSpot']>) =>
    nav.clear(spot.x, spot.z, 0.35) &&
    nav.clear(spot.dogX, spot.dogZ, 0.9) &&
    w.solids.clear({ ...spot, y: 0.7 }, 0.35, rosa.id, false) &&
    w.solids.clear({ x: spot.dogX, z: spot.dogZ, y: 0.3 }, 0.9, corgi.id, false);
  if (s.hugAt === null && s.hugSpot && !clear(s.hugSpot)) delete s.hugSpot;
  if (!s.hugSpot) {
    // Prefer space beside Rosa: an APC against a barrier can separate two
    // individually clear points into different walking pockets.
    for (const radius of [0, 0.8, 1.6, 2.4]) {
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const x = rosa.transform.x + dCos(angle) * radius,
          z = rosa.transform.z + dSin(angle) * radius;
        const candidate = { x, z, dogX: x + 0.7, dogZ: z };
        if (clear(candidate)) {
          s.hugSpot = candidate;
          break;
        }
      }
      if (s.hugSpot) break;
    }
  }
  if (!s.hugSpot) {
    // A clear point across the hull can be unreachable from Rosa's exit.
    // Keep the paired goodbye on her side before trying the opposite side.
    const nearSide = (rosa.transform.x - p.x) * side + (rosa.transform.z - p.z) * c >= 0 ? 1 : -1;
    search: for (const sign of [nearSide, -nearSide])
      for (const along of [-1, -2, 0, 1])
        for (const across of [3.5, 4.5, 5.5]) {
          const x = p.x + c * along + side * across * sign,
            z = p.z - side * along + c * across * sign;
          const candidate = { x, z, dogX: x + side * 0.7 * sign, dogZ: z + c * 0.7 * sign };
          if (clear(candidate)) {
            s.hugSpot = candidate;
            break search;
          }
        }
  }
  const spot = s.hugSpot;
  if (!spot) return false;
  // They must enter each other's personal space before the authored lift.
  // Keep the same paired exemption through approach and embrace.
  corgi.contactExempt = rosa.id;
  corgi.companion!.transitionUntil = w.tick + 2;
  w.followers.move(rosa, spot, 2, rosa.civilian!, 0.4);
  if (s.hugAt === null) w.followers.move(corgi, { x: spot.dogX, z: spot.dogZ }, 2.5, corgi.companion!, 0.25);
  if (dist(rosa.transform, spot) > 0.8 || (s.hugAt === null && dist(corgi.transform, rosa.transform) > 1.2)) return false;
  s.hugAt ??= w.tick;
  rosa.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
  rosa.civilian!.story = { clip: 'npc-hug', start: s.hugAt };
  corgi.contactExempt = rosa.id;
  corgi.companion!.transitionUntil = w.tick + 2;
  const facing = rosa.transform.yaw;
  Object.assign(corgi.transform, {
    x: rosa.transform.x + dCos(facing) * 0.3,
    y: 1.05,
    z: rosa.transform.z - dSin(facing) * 0.3,
    yaw: facing + Math.PI / 2,
  });
  w.solids.wrote(corgi, 'l9.corgi-goodbye');
  w.spatial.set(corgi.id, corgi.transform.x, corgi.transform.z);
  if (w.tick - s.hugAt < 120) return false;
  s.hugDone = true;
  rosa.civilian!.story = null;
  corgi.transform.y = 0.3;
  delete corgi.contactExempt;
  delete corgi.companion!.transitionUntil;
  controller.signal('corgi-goodbye', rosa.id);
  return true;
}

/** Publish the evacuation's solver budgets after its movement commands and after restore. */
export function publishSeparation(controller: LevelNineDriving): void {
  const limits = controller.w.solids.separationPasses,
    state = controller.state;
  limits.clear();
  if (state.evacuationAt !== null)
    for (const e of controller.w.entities.iterate()) if (e.civilian?.survivor && !e.infected) limits.set(e.id, { ordinary: 3, crowded: 1 });
  for (const id of Object.keys(state.walk?.fallback ?? {})) limits.set(Number(id), { ordinary: 0, crowded: 0 });
}
