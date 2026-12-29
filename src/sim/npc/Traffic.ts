import { actorRadius } from '../world/SolidRegistry';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Point } from './types';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';
/** Kinematic ambient lanes. Collision prediction uses braking distance, without Rapier cars. */
export class Traffic {
  private readonly target = { x: 0, z: 0 };
  private readonly cars: EntitySnapshot[] = [];
  private carRevision = -1;
  constructor(readonly world: SimWorld) {}
  private trafficCars(): readonly EntitySnapshot[] {
    if (this.carRevision !== this.world.entities.revision) {
      this.carRevision = this.world.entities.revision;
      this.cars.length = 0;
      for (const e of this.world.entities.iterate()) if (e.traffic || e.kind === 'traffic') this.cars.push(e);
    }
    return this.cars;
  }
  spawn(route: Point[], panic = false): number {
    if (route.length < 2 || !route.every(p => Number.isFinite(p.x) && Number.isFinite(p.z))) throw new RangeError('Invalid traffic lane');
    const e = this.world.entities.create({
      kind: 'traffic',
      archetype: 'veh.sedan-red',
      faction: 'environment',
      transform: { ...route[0], y: 0.5, yaw: 0 },
      health: { current: 100, max: 100 },
      traffic: { route: structuredClone(route), segment: 1, speed: 0, desired: panic ? 9 : 6, braking: 6, stopped: false, panic },
    });
    this.world.entities.agentKeys.assign(e, 'vehicle', this.world.seed);
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    this.world.solids.register(e);
    return e.id;
  }
  private blocked(e: EntitySnapshot, direction: Point, brakingDistance: number): number {
    let gap = Infinity;
    for (const pedestrian of this.world.entities.iterate()) {
      if (
        pedestrian.hidden ||
        (pedestrian.kind !== 'player' && !pedestrian.civilian && !pedestrian.escort && !pedestrian.companion) ||
        Math.abs(pedestrian.transform.y - e.transform.y) >= 1.2
      )
        continue;
      const dx = pedestrian.transform.x - e.transform.x,
        dz = pedestrian.transform.z - e.transform.z;
      const along = dx * direction.x + dz * direction.z,
        across = Math.abs(dx * direction.z - dz * direction.x);
      const radius = actorRadius(pedestrian);
      if (along > -2.35 - radius && across < 1.2 + radius && along < brakingDistance + 2.5 + radius)
        gap = Math.min(gap, along - 2.5 - radius);
    }
    return gap;
  }
  /** Pedestrian sweeps cannot enter an ambient car even when it has already stopped. */
  overlaps(position: Point): boolean {
    for (const e of this.trafficCars())
      if (e.traffic) {
        const dx = position.x - e.transform.x,
          dz = position.z - e.transform.z,
          cosine = dCos(e.transform.yaw),
          sine = dSin(e.transform.yaw);
        if (Math.abs(dx * cosine - dz * sine) < 2.35 && Math.abs(dx * sine + dz * cosine) < 1.15) return true;
      }
    return false;
  }
  update(): void {
    for (const e of this.world.entities.iterate()) {
      const t = e.traffic;
      if (t && e.health.current > 0) {
        const target = t.route[t.segment],
          dx = target.x - e.transform.x,
          dz = target.z - e.transform.z,
          distance = dHypot(dx, dz);
        if (distance < 0.1) {
          t.segment = (t.segment + 1) % t.route.length;
          continue;
        }
        this.target.x = dx / distance;
        this.target.z = dz / distance;
        const brakingDistance = (t.speed * t.speed) / (2 * t.braking) + t.speed / 60;
        const gap = this.blocked(e, this.target, brakingDistance + 0.3);
        const desired =
          (t.yieldUntil ?? 0) > this.world.tick
            ? 0
            : Number.isFinite(gap)
              ? Math.min(t.desired, Math.sqrt(Math.max(0, 2 * t.braking * (gap - 0.1))))
              : t.desired;
        t.speed = Math.max(0, Math.min(desired, t.speed + 2 / 60));
        const move = Math.max(0, Math.min(distance, t.speed / 60, gap));
        t.stopped = move < 0.001;
        e.transform.x += this.target.x * move;
        e.transform.z += this.target.z * move;
        e.transform.yaw = -dAtan2(dz, dx);
        // Where the table allows it, player cars may hit ambient cars; reaction is cosmetic kinematic knockback/HP.
        if (this.world.systems.npcs!.civilians.table.carsHitTraffic)
          for (const car of this.world.systems.vehicles?.cars.values() ?? [])
            if (
              dHypot(car.entity.transform.x - e.transform.x, car.entity.transform.z - e.transform.z) < 3 &&
              car.entity.vehicle!.speed > 4
            ) {
              e.health.current = Math.max(0, e.health.current - 20);
              t.speed = 0;
            }
      }
      if (t) this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  }
}
