/**
 * l9-train (PO 2026-12-17: "A burning, wrecked train that just keeps going in a circle. I can't stop it, I can't do anything about it.
 * But if I get in its way, it will run me over and shove me aside, and do heavy damage to my car."): the train's contacts, one sim tick.
 * The train itself has no entity and no physics body: its pose is `trainCars(tick)` (trainLoop.ts), so it can never be stopped,
 * derailed or damaged. Anything in its swept box is pushed out sideways every tick; the first contact of a pass also deals the hit.
 */
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Car } from '../../../sim/vehicles/types';
import { boxOverlap, trainCars, trainTuning as tune, type TrainCar } from './trainLoop';
import { type LevelNineDriving } from '../LevelNineDriving';

export interface TrainHit {
  at: number;
  target: 'apc' | 'vehicle' | 'courier';
  id: number;
  x: number;
  z: number;
  /** Share of max durability/health the hit took. */
  share: number;
}

function lastHit(hits: readonly TrainHit[], id: number): number {
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i].id === id) return hits[i].at;
  return -Infinity;
}

export function train(controller: LevelNineDriving): void {
  const w = controller.w,
    s = controller.state,
    tick = w.tick,
    cars = trainCars(tick);
  const hits = (s.trainHits ??= []);
  const vehicles = w.systems.vehicles!;
  for (const [id, car] of vehicles.cars) {
    if (car.entity.hidden || !car.physics.body.isEnabled() || car.physics.body.isKinematic()) continue;
    const p = car.entity.transform;
    // Broad phase: the whole train spans < 60 m.
    if (dHypot(p.x - cars[0].x, p.z - cars[0].z) > 80) continue;
    const hull = {
      x: p.x,
      z: p.z,
      dx: dCos(p.yaw),
      dz: -dSin(p.yaw),
      halfLength: car.physics.def.length / 2,
      halfWidth: car.physics.def.width / 2,
    };
    for (const c of cars) {
      const push = boxOverlap(c, hull);
      if (!push) continue;
      shove(controller, id, car, c, push, hits);
      break;
    }
  }
  const player = w.entities.get(1);
  if (player && !player.hidden && player.health.current > 0 && vehicles.active == null) {
    for (const c of cars) {
      const push = boxOverlap(c, { x: player.transform.x, z: player.transform.z, dx: 1, dz: 0, halfLength: 0.35, halfWidth: 0.35 });
      if (!push) continue;
      runOver(controller, player, c, push, hits);
      break;
    }
  }
  smash(controller, cars);
}

/** A vehicle in the way: out of the box sideways, thrown along the track and spun; the first contact of a pass is the hit. */
function shove(
  controller: LevelNineDriving,
  id: number,
  car: Car,
  c: TrainCar,
  push: { nx: number; nz: number; depth: number },
  hits: TrainHit[],
): void {
  const w = controller.w,
    tick = w.tick,
    body = car.physics.body;
  // Out sideways: the separating normal projected off the track direction (a car ahead of the nose is swept aside, not ahead).
  let side = -c.dz * push.nx + c.dx * push.nz;
  if (Math.abs(side) < 1e-6) side = 1;
  const sign = side >= 0 ? 1 : -1,
    lx = -c.dz * sign,
    lz = c.dx * sign;
  const t = body.translation();
  const out = push.depth + 0.05;
  body.setTranslation({ x: t.x + push.nx * out, y: t.y, z: t.z + push.nz * out }, true);
  car.entity.transform.x += push.nx * out;
  car.entity.transform.z += push.nz * out;
  w.spatial.set(id, car.entity.transform.x, car.entity.transform.z);
  const v = body.linvel(),
    carry = tune.speedMs * tune.carryShare;
  // Keep any faster sideways motion; always leave at least the shove and the train's carry.
  const lateral = Math.max(tune.shoveMs, v.x * lx + v.z * lz),
    along = Math.max(carry, v.x * c.dx + v.z * c.dz);
  body.setLinvel({ x: lx * lateral + c.dx * along, y: Math.max(v.y, 1.2), z: lz * lateral + c.dz * along }, true);
  if (tick - lastHit(hits, id) < tune.hitCooldownTicks) return;
  // Spin away from the side that was struck: a hit ahead of the hull's centre turns the nose with the train.
  const ahead = (car.entity.transform.x - c.x) * c.dx + (car.entity.transform.z - c.z) * c.dz;
  body.setAngvel({ x: 0, y: (ahead >= 0 ? 1 : -1) * sign * tune.spin, z: 0 }, true);
  const apc = car.entity.id === controller.car.entity.id;
  const before = car.entity.health.current,
    amount = car.entity.health.max * tune.hullShare;
  w.systems.vehicles!.damage(id, amount);
  const share = (before - car.entity.health.current) / car.entity.health.max;
  const x = car.entity.transform.x - push.nx * car.physics.def.width * 0.5,
    z = car.entity.transform.z - push.nz * car.physics.def.width * 0.5;
  hits.push({ at: tick, target: apc ? 'apc' : 'vehicle', id, x, z, share });
  // Shared impact feedback: a heavy metal ram (sparks, chips, dust, crash layers, the hull's jolt).
  w.events.emit({ type: 'prop.impact', tick, sourceId: id, position: { x, y: 1.2, z }, material: 'metal', impulse: 80 });
  w.events.emit({
    type: 'noise',
    tick,
    sourceId: id,
    actionId: 'l9.train',
    position: { x, y: 1, z },
    radius: 40,
    loudness: 1,
    kind: 'crash',
  });
  controller.signal(apc ? 'train-hit-apc' : 'train-hit-vehicle', id);
}

/** The courier on foot: knocked flying off the track with heavy damage (once per pass). */
function runOver(
  controller: LevelNineDriving,
  player: EntitySnapshot,
  c: TrainCar,
  push: { nx: number; nz: number; depth: number },
  hits: TrainHit[],
): void {
  const w = controller.w,
    tick = w.tick;
  const side = -c.dz * (player.transform.x - c.x) + c.dx * (player.transform.z - c.z) >= 0 ? 1 : -1;
  const dir = { x: -c.dz * side * 0.8 + c.dx * 0.6, z: c.dx * side * 0.8 + c.dz * 0.6 };
  const first = tick - lastHit(hits, 1) >= tune.hitCooldownTicks;
  w.knockback.apply(player, dir, first ? tune.courierKnockM : push.depth + 0.4);
  if (!first) return;
  const before = player.health.current;
  const god = w.systems.combat?.damage.god || w.debug.inspectionGhost;
  if (!god) w.systems.player?.damage(Math.round(player.health.max * tune.courierShare), tick, true);
  hits.push({ at: tick, target: 'courier', id: 1, x: player.transform.x, z: player.transform.z, share: (before - player.health.current) / player.health.max });
  w.events.emit({ type: 'prop.impact', tick, sourceId: 1, position: { x: player.transform.x, y: 1, z: player.transform.z }, material: 'metal', impulse: 60 });
  controller.signal('train-hit-courier', 1);
}

/** Infected (and their corpses) on the track are smashed aside; the train never slows. */
function smash(controller: LevelNineDriving, cars: readonly TrainCar[]): void {
  const w = controller.w,
    found: number[] = [];
  for (const c of cars) {
    w.spatial.query({ x: c.x, z: c.z, r: c.halfLength + 1 }, found);
    for (const id of found) {
      const e = w.entities.get(id);
      if (!e?.infected || e.hidden || e.attachedTo !== undefined) continue;
      const push = boxOverlap(c, { x: e.transform.x, z: e.transform.z, dx: 1, dz: 0, halfLength: 0.3, halfWidth: 0.3 });
      if (!push) continue;
      const side = -c.dz * (e.transform.x - c.x) + c.dx * (e.transform.z - c.z) >= 0 ? 1 : -1;
      const dir = { x: -c.dz * side * 0.7 + c.dx * 0.7, z: c.dx * side * 0.7 + c.dz * 0.7 };
      if (e.health.current > 0)
        w.systems.combat?.damage.apply({
          attackId: 0x5000_0000 + w.tick,
          actionId: controller.car.entity.archetype,
          sourceId: controller.car.entity.id,
          targetId: id,
          origin: { x: c.x, z: c.z },
          direction: dir,
          base: 5000,
          multiplier: 1,
          type: 'vehicle',
          knockback: 6,
          stagger: 1,
          permanent: true,
        });
      if (boxOverlap(c, { x: e.transform.x, z: e.transform.z, dx: 1, dz: 0, halfLength: 0.3, halfWidth: 0.3 }))
        w.knockback.apply(e, dir, push.depth + 0.5);
    }
  }
}
