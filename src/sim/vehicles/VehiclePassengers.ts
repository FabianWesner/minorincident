import { dropPath } from '../steering/route';
/** Logical passenger rosters and their continuous doorway, seat and disembark transitions. */
import * as RAPIER from '@dimforge/rapier3d-compat';
import { survivor } from '../../data/survivor';
import { vehicleBoardingTicks } from '../../data/vehicles';
import { dAtan2, dCos, dSin, dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { Vehicles } from './Vehicles';
import type { Car, VehiclePassenger } from './types';

/** Behind the door by so much the whole body is in the vehicle. */
const insideM = 1.25;

export class VehiclePassengers {
  private readonly exitShape = new RAPIER.Capsule(survivor.height / 2 - survivor.radius, survivor.radius);
  private readonly identity = { x: 0, y: 0, z: 0, w: 1 };
  private readonly position = { x: 0, y: survivor.height / 2 + 0.02, z: 0 };
  constructor(
    private readonly world: SimWorld,
    private readonly vehicles: Vehicles,
    private readonly operable: (car: Car) => boolean,
  ) {}
  private localPoint(car: Car, x: number, z: number): void {
    const p = car.entity.transform,
      c = dCos(p.yaw),
      s = dSin(p.yaw);
    this.position.x = p.x + c * x + s * z;
    this.position.z = p.z - s * x + c * z;
  }
  /** Authored passenger entry, falling back to the driver's doorway on older transports. */
  passengerDoor(carId: number): { x: number; z: number } {
    const car = this.vehicles.cars.get(carId)!;
    const entry = car.physics.def.transport?.entry;
    this.localPoint(car, entry?.x ?? car.physics.def.doorX, entry?.z ?? car.physics.def.width / 2 + 0.55);
    return { x: this.position.x, z: this.position.z };
  }
  /** Boarding retains the complete logical roster, independent of visual seat count. `reach` widens the door radius for callers
   * whose approach target sits inside the hull's nav margin (diagonally parked APC); the caller guarantees the actor is on the outer side of the door. */
  boardPassenger(carId: number, actorId: number, reach?: number): boolean {
    const car = this.vehicles.cars.get(carId),
      actor = this.world.entities.get(actorId);
    if (
      !car?.physics.def.transport ||
      (!actor?.civilian && !actor?.companion && !actor?.escort) ||
      actor.health.current <= 0 ||
      actor.civilian?.pet ||
      actor.infected ||
      actorId === 1 ||
      !this.operable(car) ||
      car.physics.speed >= 1 ||
      actor.passengerOf !== undefined
    )
      return false;
    const entry = this.passengerDoor(carId);
    if (dHypot(actor.transform.x - entry.x, actor.transform.z - entry.z) > (reach ?? (actor.companion ? 1.2 : 0.7))) return false;
    const c = actor.civilian;
    const passenger: VehiclePassenger = {
      id: actorId,
      seat: (car.entity.vehicle!.passengers?.length ?? 0) % car.physics.def.transport.seats.length,
      phase: 'enter',
      started: this.world.tick,
      from: { ...actor.transform },
      pauseUntil: c?.pauseUntil ?? 0,
      floorY: c?.floorY,
      story: c?.story ? { ...c.story } : c?.story,
    };
    (car.entity.vehicle!.passengers ??= []).push(passenger);
    actor.passengerOf = carId;
    if (c) {
      c.pauseUntil = Number.MAX_SAFE_INTEGER;
      dropPath(c, 'path');
    }
    return true;
  }
  /** Escape lanes provide their complete group, including losses; no kill-count condition. */
  groupBoarded(carId: number, roster: readonly number[]): boolean {
    const car = this.vehicles.cars.get(carId);
    if (
      !car?.physics.def.transport ||
      !this.operable(car) ||
      this.world.entities.get(1)!.health.current <= 0 ||
      car.entity.vehicle!.driver !== 1
    )
      return false;
    if (
      this.vehicles.transition?.carId === carId &&
      this.vehicles.transition.kind === 'enter' &&
      this.world.tick - this.vehicles.transition.tick < vehicleBoardingTicks
    )
      return false;
    return roster.every(id => {
      const actor = this.world.entities.get(id);
      return (
        !!actor &&
        (actor.health.current <= 0 ||
          !!actor.infected ||
          car.entity.vehicle!.passengers?.some(p => p.id === id && p.phase === 'seated') === true)
      );
    });
  }
  disembarkPassenger(carId: number, actorId: number): boolean {
    const car = this.vehicles.cars.get(carId),
      passenger = car?.entity.vehicle!.passengers?.find(p => p.id === actorId),
      actor = this.world.entities.get(actorId);
    if (!car || !passenger || !actor || passenger.phase !== 'seated') return false;
    const passengerExitSearchDepth = this.vehicles.vehiclePolicy?.passengerExitSearchDepth?.(car.entity.id) ?? 4;
    for (const side of [1, -1])
      for (let offset = 0; offset <= passengerExitSearchDepth; offset++) {
        const entry = car.physics.def.transport?.entry;
        if (entry) this.localPoint(car, entry.x - 0.8 - offset * 0.8, entry.z + side * 0.9);
        else this.localPoint(car, car.physics.def.doorX - offset * 0.8, side * (car.physics.def.width / 2 + 0.65));
        const nav = this.world.systems.infected?.nav;
        if (nav && !nav.contains(this.position.x, this.position.z, actor.combat?.radius ?? survivor.radius)) continue;
        if (!this.world.solids.clear(this.position, actor.combat?.radius ?? survivor.radius, actorId)) continue;
        if (
          [...this.world.entities.iterate()].some(
            e =>
              e.id !== actorId &&
              !e.hidden &&
              e.health.current > 0 &&
              (e.civilian || e.survivor) &&
              dHypot(e.transform.x - this.position.x, e.transform.z - this.position.z) < 0.8,
          )
        )
          continue;
        if (
          this.world.physics.world!.intersectionWithShape(
            this.position,
            this.identity,
            this.exitShape,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined,
            this.world.physics.playerCollider!,
          )
        )
          continue;
        passenger.side = side;
        passenger.phase = 'exit';
        passenger.started = this.world.tick;
        passenger.from = { ...actor.transform };
        passenger.to = { ...this.position, y: actor.companion ? 0.3 : this.position.y, yaw: car.entity.transform.yaw };
        return true;
      }
    return false;
  }
  update(car: Car): void {
    const passengers = car.entity.vehicle!.passengers;
    if (!passengers) return;
    for (let i = passengers.length - 1; i >= 0; i--) {
      const p = passengers[i],
        actor = this.world.entities.get(p.id);
      if (!actor) continue;
      const elapsed = this.world.tick - p.started,
        c = actor.civilian!;
      const seat = car.physics.def.transport!.seats[p.seat ?? i % car.physics.def.transport!.seats.length];
      this.localPoint(car, seat.x, seat.z);
      const seated = {
        ...this.position,
        y: car.entity.transform.y - (car.physics.def.suspension + car.physics.def.wheelRadius + 0.15) + seat.y,
        yaw: car.entity.transform.yaw,
      };
      if (p.phase === 'seated') {
        Object.assign(actor.transform, seated);
        actor.hidden = true;
        this.world.spatial.delete(actor.id);
        continue;
      }
      const reached = { ...actor.transform };
      const entering = p.phase === 'enter';
      const entry = car.physics.def.transport?.entry;
      if (entry) this.localPoint(car, entry.x, entry.z);
      else this.localPoint(car, car.physics.def.doorX, (p.side ?? 1) * (car.physics.def.width / 2 + 0.05));
      const door = { ...this.position, y: car.physics.def.stepHeight + (actor.companion ? 0.3 : 0.7), yaw: car.entity.transform.yaw };
      // One step up at the door and on until the whole body is inside.
      if (entry) this.localPoint(car, entry.x - Math.sign(entry.x) * insideM, entry.z);
      else this.localPoint(car, car.physics.def.doorX, (p.side ?? 1) * (car.physics.def.width / 2 - insideM / 2));
      const inside = { ...this.position, y: door.y + 0.25, yaw: door.yaw };
      // The hidden walk between doorway and seat is still continuous in the authoritative snapshot.
      const toSeat = entering && elapsed > 42,
        toDoor = !entering && elapsed < 12,
        up = entering && elapsed <= 24;
      const start = toSeat ? inside : up || toDoor ? p.from : door;
      const target = toSeat ? seated : up || toDoor ? door : entering ? inside : p.to!;
      const t = Math.max(
          0,
          Math.min(1, toSeat ? (elapsed - 42) / 18 : up ? elapsed / 24 : entering ? (elapsed - 24) / 18 : toDoor ? elapsed / 12 : (elapsed - 12) / 30),
        ),
        weight = entering && !toSeat ? t : t * t * (3 - 2 * t);
      actor.transform.x = start.x + (target.x - start.x) * weight;
      actor.transform.z = start.z + (target.z - start.z) * weight;
      actor.transform.y = start.y + (target.y - start.y) * weight;
      const dx = target.x - start.x,
        dz = target.z - start.z;
      if (entering && dHypot(dx, dz) > 0.05) actor.transform.yaw = -dAtan2(dz, dx);
      else actor.transform.yaw = car.entity.transform.yaw + (entering ? Math.PI / 2 : -Math.PI / 2);
      actor.hidden = entering ? elapsed >= 42 : elapsed < 12;
      if (c) {
        c.floorY = actor.transform.y - 0.7;
        c.story = entering ? null : { clip: 'npc-stand-up', start: p.started };
      }
      if (actor.hidden) this.world.spatial.delete(actor.id);
      else this.world.spatial.set(actor.id, actor.transform.x, actor.transform.z);
      if (elapsed < vehicleBoardingTicks) continue;
      if (entering) {
        p.phase = 'seated';
        actor.hidden = true;
        this.world.events.emit({
          type: 'vehicle.entered',
          tick: this.world.tick,
          sourceId: car.entity.id,
          targetId: actor.id,
          role: 'passenger',
        });
      } else {
        if (!this.world.solids.clear(p.to!, actor.combat?.radius ?? survivor.radius, actor.id)) {
          // Separation can move an exiting evacuee away from a newly occupied
          // door spot. Finish at that clear, already reached position instead
          // of pulling them back into the APC and replaying the exit forever.
          if (
            this.world.systems.missions?.controller?.vehicles?.exitFinishes?.(actor.id) &&
            !actor.hidden &&
            dHypot(reached.x - p.to!.x, reached.z - p.to!.z) <= 1.2 &&
            this.world.solids.clear(reached, actor.combat?.radius ?? survivor.radius, actor.id)
          )
            p.to = reached;
          else {
            p.phase = 'seated';
            actor.hidden = true;
            continue;
          }
        }
        Object.assign(actor.transform, p.to);
        actor.hidden = false;
        delete actor.passengerOf;
        if (c) {
          c.pauseUntil = p.pauseUntil;
          c.floorY = p.floorY;
          c.story = p.story ?? null;
        }
        passengers.splice(i, 1);
        this.world.events.emit({
          type: 'vehicle.exited',
          tick: this.world.tick,
          sourceId: car.entity.id,
          targetId: actor.id,
          role: 'passenger',
        });
      }
    }
  }
}
