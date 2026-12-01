import { actorRadius } from '../world/SolidRegistry';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Point } from './types';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';
/** Kinematic ambient lanes and convoy. Collision prediction uses braking distance, without Rapier cars. */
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
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    this.world.solids.register(e);
    return e.id;
  }
  /** Sample E07's Catmull-Rom migration spline once; convoy members share the sampled route. */
  convoy(route: Point[], count = 3): number[] {
    if (route.length < 2 || !route.every(p => Number.isFinite(p.x) && Number.isFinite(p.z)) || !Number.isInteger(count) || count < 1)
      throw new RangeError('Invalid convoy');
    const samples: Point[] = [],
      ids: number[] = [];
    let length = 0;
    for (let i = 0; i <= 256; i++) {
      const t = (i / 256) * (route.length - 1),
        segment = Math.min(route.length - 2, Math.floor(t)),
        u = t - segment;
      const p0 = route[Math.max(0, segment - 1)],
        p1 = route[segment],
        p2 = route[segment + 1],
        p3 = route[Math.min(route.length - 1, segment + 2)],
        p = { x: 0, z: 0 };
      for (const axis of ['x', 'z'] as const)
        p[axis] =
          0.5 *
          (2 * p1[axis] +
            (-p0[axis] + p2[axis]) * u +
            (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * u * u +
            (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * u * u * u);
      if (i) length += dHypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
      samples.push(p);
    }
    for (let i = 0; i < count; i++) {
      const e = this.world.entities.create({
        kind: 'convoy',
        archetype: ['veh.school-bus', 'veh.ambulance', 'veh.pickup'][i % 3],
        faction: 'escort',
        transform: {
          x: route[0].x - ((route[1].x - route[0].x) / (dHypot(route[1].x - route[0].x, route[1].z - route[0].z) || 1)) * i * 7,
          z: route[0].z - ((route[1].z - route[0].z) / (dHypot(route[1].x - route[0].x, route[1].z - route[0].z) || 1)) * i * 7,
          y: 0.5,
          yaw: 0,
        },
        health: { current: 1000, max: 1000 },
        convoy: { route, samples, distance: -i * 7, length, state: 'stop', speed: 3, offset: i * 7 },
      });
      ids.push(e.id);
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
      this.world.solids.register(e);
    }
    return ids;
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
        if (this.world.npcs!.civilians.table.carsHitTraffic)
          for (const car of this.world.vehicles?.cars.values() ?? [])
            if (
              dHypot(car.entity.transform.x - e.transform.x, car.entity.transform.z - e.transform.z) < 3 &&
              car.entity.vehicle!.speed > 4
            ) {
              e.health.current = Math.max(0, e.health.current - 20);
              t.speed = 0;
            }
      }
      const c = e.convoy;
      if (c && c.state !== 'arrived' && c.state !== 'destroyed') {
        if (e.health.current <= 0) {
          c.state = 'destroyed';
          this.world.events.emit({ type: 'mission.failed', tick: this.world.tick, reason: 'target-destroyed' });
          continue;
        }
        // Arc-length lookup over the pre-sampled spline, keeping convoy spacing in metres.
        const nextDistance = c.distance + c.speed / 60;
        let remaining = Math.max(0, nextDistance),
          segment = 1;
        while (segment < c.samples.length - 1) {
          const a = c.samples[segment - 1],
            b = c.samples[segment],
            length = dHypot(b.x - a.x, b.z - a.z);
          if (remaining <= length) break;
          remaining -= length;
          segment++;
        }
        const a = c.samples[segment - 1],
          b = c.samples[segment],
          length = dHypot(b.x - a.x, b.z - a.z) || 1,
          ratio = Math.min(1, remaining / length);
        this.target.x = (b.x - a.x) / length;
        this.target.z = (b.z - a.z) / length;
        const ahead =
          this.world.infected!.nav.clear(e.transform.x + this.target.x * 3, e.transform.z + this.target.z * 3, 1) &&
          this.blocked(e, this.target, 4) > 1;
        c.state = ahead ? 'go' : 'stop';
        if (ahead) {
          c.distance = nextDistance;
          e.transform.x = nextDistance < 0 ? c.route[0].x + this.target.x * nextDistance : a.x + (b.x - a.x) * ratio;
          e.transform.z = nextDistance < 0 ? c.route[0].z + this.target.z * nextDistance : a.z + (b.z - a.z) * ratio;
          e.transform.yaw = -dAtan2(this.target.z, this.target.x);
          if (c.distance >= c.length) c.state = 'arrived';
        }
      }
      if (t || c) this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  }
}
