import { sideOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import { staticCollision } from '../../content/assets/staticCollision';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { l2, l2TruckPath } from './data';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { CoverWall } from '../../sim/combat/HitQuery';
import { dCos, dSin, dHypot, dHypot3, dAtan2, dAtan } from '../../core/deterministicMath';
import { setAutopilot } from '../../sim/vehicles/levelCommands';

export type TruckRideState = { truckId: number; rideS: number; rideV: number };
type TruckPose = { x: number; z: number; yaw: number };
/** Rectangle SAT; dimensions are the full drawn/physics footprint, never a centre-point distance. */
function truckBoxOverlap(p: TruckPose, length: number, width: number, q: TruckPose, qLength: number, qWidth: number): boolean {
  if (Math.abs(q.x - p.x) > (length + width + qLength + qWidth) / 2 || Math.abs(q.z - p.z) > (length + width + qLength + qWidth) / 2)
    return false;
  const c = dCos(p.yaw),
    s = dSin(p.yaw),
    qc = dCos(q.yaw),
    qs = dSin(q.yaw),
    dx = q.x - p.x,
    dz = q.z - p.z;
  for (const [ax, az] of [
    [c, -s],
    [s, c],
    [qc, -qs],
    [qs, qc],
  ]) {
    const a = (Math.abs(ax * c - az * s) * length) / 2 + (Math.abs(ax * s + az * c) * width) / 2;
    const b = (Math.abs(ax * qc - az * qs) * qLength) / 2 + (Math.abs(ax * qs + az * qc) * qWidth) / 2;
    if (Math.abs(dx * ax + dz * az) >= a + b) return false;
  }
  return true;
}
/** Signed SAT clearance: negative means penetration; larger values mean the footprints are farther apart. */
function truckPropClearance(
  p: TruckPose,
  length: number,
  width: number,
  prop: NonNullable<SimWorld['systems']['props']>['items'][number],
  margin: number,
  exact = false,
): number {
  const centre = prop.collider.translation(),
    q = prop.collider.rotation();
  // Project the actual cuboid into X/Z: a tipped bin's height becomes part of its footprint.
  const axes = [
    [1 - 2 * (q.y * q.y + q.z * q.z), 2 * (q.x * q.z - q.w * q.y)],
    [2 * (q.x * q.y - q.w * q.z), 2 * (q.y * q.z + q.w * q.x)],
    [2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)],
  ];
  const c = dCos(p.yaw),
    s = dSin(p.yaw),
    dx = centre.x - p.x,
    dz = centre.z - p.z;
  let clearance = -Infinity;
  for (const [ax, az] of [[c, -s], [s, c], ...axes.map(([x, z]) => [z, -x])]) {
    if (ax * ax + az * az < 1e-8) continue;
    const a = Math.abs(ax * c - az * s) * (length / 2 + margin) + Math.abs(ax * s + az * c) * (width / 2 + margin);
    const b = axes.reduce((sum, [x, z], i) => sum + Math.abs(ax * x + az * z) * prop.half[i], 0);
    const gap = (Math.abs(dx * ax + dz * az) - (a + b)) / dHypot(ax, az);
    if (!exact && gap >= 0) return gap;
    clearance = Math.max(clearance, gap);
  }
  return clearance;
}
export function truckBodyOverlap(p: TruckPose, length: number, width: number, e: EntitySnapshot, world: SimWorld, margin = 0): boolean {
  const car = world.systems.vehicles?.cars.get(e.id);
  if (car || e.traffic) {
    const boxes = staticCollision[car?.physics.def.asset ?? e.archetype ?? '']?.boxes ?? [];
    const drawnLength = Math.max(car?.physics.def.length ?? 4.2, ...boxes.map(b => Math.max(Math.abs(b.min[0]), Math.abs(b.max[0])) * 2));
    const drawnWidth = Math.max(car?.physics.def.width ?? 1.8, ...boxes.map(b => Math.max(Math.abs(b.min[2]), Math.abs(b.max[2])) * 2));
    return truckBoxOverlap(p, length + margin * 2, width + margin * 2, e.transform, drawnLength, drawnWidth);
  }
  const prop = e.kind === 'physics-prop' ? world.systems.props?.items.find(p => p.entityId === e.id) : undefined;
  if (prop) return truckPropClearance(p, length, width, prop, margin) < 0;
  const c = dCos(p.yaw),
    s = dSin(p.yaw),
    dx = e.transform.x - p.x,
    dz = e.transform.z - p.z;
  const ox = Math.max(0, Math.abs(dx * c - dz * s) - length / 2),
    oz = Math.max(0, Math.abs(dx * s + dz * c) - width / 2);
  const radius = (e.civilian?.state === 'finished' ? 0.85 : (e.combat?.radius ?? 0.35)) + margin;
  return ox * ox + oz * oz < radius * radius;
}
export function truckWallOverlap(p: TruckPose, length: number, width: number, w: CoverWall, margin = 0): boolean {
  return truckBoxOverlap(p, length + margin * 2, width + margin * 2, { ...w, yaw: 0 }, w.halfX * 2, w.halfZ * 2);
}

/** Arc-length lookup on the authored right-lane connectors. Position and tangent share the same curve. */
export function truckPoseAt(distance: number) {
  const path = l2TruckPath,
    at = Math.max(0, Math.min(path.at(-1)!.s, distance));
  let low = 0,
    high = path.length - 1;
  while (high - low > 1) {
    const k = (low + high) >>> 1;
    if (path[k].s < at) low = k;
    else high = k;
  }
  const a = path[low],
    b = path[high],
    f = (at - a.s) / (b.s - a.s || 1);
  const delta = dAtan2(dSin(b.yaw - a.yaw), dCos(b.yaw - a.yaw));
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    yaw: a.yaw + delta * f,
    curvature: a.curvature + (b.curvature - a.curvature) * f,
    limit: Math.min(a.limit, b.limit),
    section: f < 0.5 ? a.section : b.section,
  };
}

/** Same driver runs the mission and Scene Lab. Siren yielding is a walk to a kerb; an immovable obstruction holds the truck. */
/** Ticks the truck stands held by loose props alone before it shoves them aside, and how long it tries one side. */
const PROP_HOLD_TICKS = 60,
  PROP_SIDE_TICKS = 180;
export class L2TruckDrive {
  readonly length = l2TruckPath.at(-1)!.s;
  /** Ticks the truck has stood held only by loose props (driver-local; a restored driver starts a new hold). */
  private propHold = 0;
  constructor(
    private readonly world: SimWorld,
    readonly state: TruckRideState,
  ) {}
  private yield(e: EntitySnapshot, p: TruckPose): void {
    const c = e.civilian;
    if (!c || c.ally || e.health.current <= 0 || !['calm', 'hide', 'alarmed'].includes(c.state)) return;
    if (
      c.vehicleYield &&
      c.vehicleYield.until > this.world.tick &&
      dHypot(e.transform.x - c.vehicleYield.target.x, e.transform.z - c.vehicleYield.target.z) < 6
    )
      return;
    const cs = dCos(p.yaw),
      sn = dSin(p.yaw),
      dx = e.transform.x - p.x,
      dz = e.transform.z - p.z,
      along = dx * cs - dz * sn;
    const side = Math.sign(dx * sn + dz * cs) || sideOf(keyed(e));
    for (const k of [side, -side])
      for (let offset = 2.8; offset <= 5; offset += 0.5) {
        const target = { x: p.x + cs * along + sn * k * offset, z: p.z - sn * along + cs * k * offset };
        if (!this.world.systems.infected!.nav.clear(target.x, target.z, 0.4)) continue;
        const moved = { ...e, transform: { ...e.transform, ...target } };
        // A kerb on the inside of a bend can still be in the rear body sweep: clear the entire connector.
        if (
          l2TruckPath.some(
            q => Math.abs(q.x - target.x) < 5 && Math.abs(q.z - target.z) < 5 && truckBodyOverlap(q, 7.4, 2.1, moved, this.world, 0.5),
          )
        )
          continue;
        c.vehicleYield = { target, until: this.world.tick + 600 };
        c.path.length = 0;
        c.goal = -1;
        return;
      }
  }
  /** Bodies whose bounding circle comes within `range` (+ its own radius and a 0.4 m margin) of the truck centre. */
  private nearbyBodies(t: { x: number; z: number }, range: number): EntitySnapshot[] {
    const { world, state: s } = this;
    return [...world.entities.iterate()].filter(e => {
      if (
        e.id === s.truckId ||
        e.hidden ||
        e.infected ||
        !(e.civilian || e.companion || e.vehicle || e.traffic || e.kind === 'physics-prop')
      )
        return false;
      const prop = e.kind === 'physics-prop' ? world.systems.props?.items.find(p => p.entityId === e.id) : undefined;
      const other = world.systems.vehicles!.cars.get(e.id);
      const boxes = other || e.traffic ? (staticCollision[other?.physics.def.asset ?? e.archetype ?? '']?.boxes ?? []) : [];
      const radius = prop
        ? dHypot3(prop.half[0], prop.half[1], prop.half[2])
        : other || e.traffic
          ? dHypot(
              Math.max((other?.physics.def.length ?? 4.2) / 2, ...boxes.map(b => Math.max(Math.abs(b.min[0]), Math.abs(b.max[0])))),
              Math.max((other?.physics.def.width ?? 1.8) / 2, ...boxes.map(b => Math.max(Math.abs(b.min[2]), Math.abs(b.max[2])))),
            )
          : e.civilian?.state === 'finished'
            ? 0.85
            : (e.combat?.radius ?? 0.35);
      const centre = prop?.collider.translation() ?? e.transform;
      // Every upcoming pose is at most `reach` away in a straight line. Bounding spheres also enclose tipped props.
      return dHypot(centre.x - t.x, centre.z - t.z) <= range + radius + 0.4;
    });
  }
  step(): boolean {
    const { world, state: s } = this,
      car = world.systems.vehicles!.cars.get(s.truckId);
    if (!car) return false;
    const def = car.physics.def,
      old = s.rideV,
      brake = l2.ride.brakeMs2;
    const reach = (old * old) / (2 * brake) + 12;
    const t = car.entity.transform;
    const truckRadius = dHypot(def.length, def.width) / 2;
    const bodies = this.nearbyBodies(t, reach + truckRadius);
    const walls = world.systems.infected!.nav.walls.filter(
      w => Math.abs(w.x - t.x) < reach + w.halfX + 5 && Math.abs(w.z - t.z) < reach + w.halfZ + 5,
    );
    // Carried props may already touch the rear bumper when the truck is boarded.
    // Permit only departure that increases their exact SAT clearance. Future poses
    // which worsen the contact still brake; front/side obstructions keep the usual margin.
    const departing = new Map<
      number,
      { prop: NonNullable<SimWorld['systems']['props']>['items'][number]; clearance: number; actual: number }
    >();
    const current = truckPoseAt(s.rideS),
      next = truckPoseAt(s.rideS + 0.2),
      cs = dCos(current.yaw),
      sn = dSin(current.yaw);
    for (const e of bodies)
      if (e.kind === 'physics-prop') {
        const prop = world.systems.props!.items.find(p => p.entityId === e.id)!;
        const centre = prop.collider.translation();
        if ((centre.x - current.x) * cs - (centre.z - current.z) * sn >= -def.length / 2) continue;
        const clearance = truckPropClearance(current, def.length, def.width, prop, 0.4, true);
        const actual = truckPropClearance(current, def.length, def.width, prop, 0, true);
        if (
          clearance < 0 &&
          truckPropClearance(next, def.length, def.width, prop, 0.4, true) > clearance &&
          truckPropClearance(next, def.length, def.width, prop, 0, true) >= actual
        )
          departing.set(e.id, { prop, clearance, actual });
      }
    let gap = Infinity,
      otherGap = Infinity;
    /** Loose props in the footprint ahead, with the pose that first reaches each. */
    const propBlockers = new Map<number, TruckPose>();
    for (let ds = 0; ds <= reach; ds += 0.2) {
      const p = truckPoseAt(s.rideS + ds);
      for (const e of bodies)
        if (
          truckBodyOverlap(p, def.length, def.width, e, world, e.traffic?.stopped && (e.traffic.yieldUntil ?? 0) > world.tick ? 0.12 : 0.4)
        ) {
          const rear = departing.get(e.id);
          if (
            rear &&
            truckPropClearance(p, def.length, def.width, rear.prop, 0.4, true) >= rear.clearance &&
            truckPropClearance(p, def.length, def.width, rear.prop, 0, true) >= rear.actual
          )
            continue;
          this.yield(e, p);
          // Ambient traffic stops for the siren as the engine approaches its crossing.
          if (e.traffic) e.traffic.yieldUntil = world.tick + 120;
          gap = Math.min(gap, ds);
          if (e.kind === 'physics-prop') {
            if (!propBlockers.has(e.id)) propBlockers.set(e.id, p);
          } else otherGap = Math.min(otherGap, ds);
        }
      if (walls.some(w => truckWallOverlap(p, def.length, def.width, w, 0.12))) {
        gap = Math.min(gap, ds);
        otherGap = Math.min(otherGap, ds);
      }
    }
    this.clearLooseProps(old, gap, otherGap, propBlockers);
    const at = truckPoseAt(s.rideS),
      remaining = this.length - s.rideS;
    const cap = Math.sqrt(2 * brake * Math.max(0, gap - 0.6));
    // The baked backward speed envelope brakes before curvature starts, including the full stop at arrival.
    const target = Math.min(at.limit, cap, Math.sqrt(2 * brake * remaining));
    s.rideV += Math.max(-brake / 60, Math.min(l2.ride.accelMs2 / 60, target - old));
    const distance = Math.min(remaining, (old + s.rideV) / 120);
    s.rideS += distance;
    const p = truckPoseAt(s.rideS),
      y = car.physics.body.translation().y;
    // Infected never hold the siren ride. Sweep the next footprint, then shove bodies
    // sideways out of the chassis before publishing its pose (including downed bodies).
    if (s.rideV > 0) this.shoveInfected(car, p);
    car.physics.body.setNextKinematicTranslation({ x: p.x, y, z: p.z });
    car.physics.body.setNextKinematicRotation({ x: 0, y: dSin(p.yaw / 2), z: 0, w: dCos(p.yaw / 2) });
    Object.assign(car.entity.transform, { x: p.x, z: p.z, yaw: p.yaw });
    const steer = dAtan(def.wheelbase * p.curvature);
    car.physics.steeringAngle = steer;
    car.physics.intent.steer = steer / def.steering;
    car.entity.vehicle!.speed = s.rideV;
    car.entity.vehicle!.steer = steer;
    car.entity.vehicle!.braking = s.rideV < old;
    return remaining < 0.002 && s.rideV < 0.12;
  }

  /**
   * A loose prop (a bench, bin or crate someone pushed onto the road) never holds the siren ride for good (PO 2026-12-16,
   * "there is a bank stopping the car"): once the stopped truck has waited `PROP_HOLD_TICKS` with only props in front, it
   * slides each one sideways off its path, first to the side the prop already leans to, then alternating. People, vehicles,
   * walls and heavy props still hold it.
   */
  private clearLooseProps(speed: number, gap: number, otherGap: number, props: Map<number, TruckPose>): void {
    if (speed > 0.05 || !props.size || gap > 1.2 || otherGap <= gap + 0.6) {
      this.propHold = 0;
      return;
    }
    if (++this.propHold < PROP_HOLD_TICKS) return;
    const flip = Math.floor((this.propHold - PROP_HOLD_TICKS) / PROP_SIDE_TICKS) % 2 ? -1 : 1;
    for (const [id, p] of props) {
      const e = this.world.entities.get(id);
      if (!e) continue;
      const c = dCos(p.yaw),
        sn = dSin(p.yaw),
        cross = (e.transform.x - p.x) * sn + (e.transform.z - p.z) * c,
        side = (Math.sign(cross) || sideOf(keyed(e))) * flip;
      this.world.systems.props?.shoveAside(id, sn * side, c * side);
    }
  }
  /** Infected never hold the siren ride: bodies in the next footprint are shoved sideways out of the chassis (downed ones too). */
  private shoveInfected(
    car: NonNullable<ReturnType<NonNullable<SimWorld['systems']['vehicles']>['cars']['get']>>,
    p: ReturnType<typeof truckPoseAt>,
  ): void {
    const { world, state: s } = this,
      def = car.physics.def;
    if (s.rideV > 0)
      for (const e of world.entities.iterate()) {
        if (!e.infected || e.hidden || !truckBodyOverlap(p, def.length, def.width, e, world, 0.2)) continue;
        const c = dCos(p.yaw),
          sn = dSin(p.yaw);
        const cross = (e.transform.x - p.x) * sn + (e.transform.z - p.z) * c;
        const side = Math.sign(cross) || sideOf(keyed(e));
        const direction = { x: sn * side, z: c * side };
        const shove = def.width / 2 + (e.combat?.radius ?? 0.35) + 0.5 - Math.abs(cross);
        if (e.health.current > 0)
          world.systems.combat!.damage.apply({
            attackId: world.tick,
            actionId: car.entity.archetype,
            sourceId: s.truckId,
            targetId: e.id,
            origin: p,
            direction,
            base: Math.max(1, s.rideV) * 30 * def.ramStrength,
            multiplier: 1,
            type: 'vehicle',
            knockback: shove,
            stagger: 1.4,
            knockdown: true,
          });
        else world.knockback.apply(e, direction, shove);
      }
  }
  /** Keep the driverless kinematic truck out of the player vehicle controls. */
  prepare(): void {
    const car = this.world.systems.vehicles!.cars.get(this.state.truckId)!;
    car.physics.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    car.noEnterUntil = Number.MAX_SAFE_INTEGER;
    setAutopilot(this.world.systems.vehicles!, this.state.truckId, intent => {
      intent.steer = car.physics.steeringAngle / car.physics.def.steering;
      intent.brake = car.entity.vehicle!.braking;
    });
  }
}
