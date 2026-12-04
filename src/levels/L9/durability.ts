/** L9 owns the mission APC durability floor. Its numeric stage and speed calculations run through the
 * declared vehicle durability seam; ordinary vehicles keep the shared damage and driving behavior. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Car } from '../../sim/vehicles/types';
import type { VehicleDurability } from '../../sim/vehicles/vehicleDurability';
import { vehicleSurfaceCap } from '../../sim/vehicles/vehicleSurface';
import type { EntitySnapshot } from '../../sim/world/types';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { dCos, dSin, dHypot3 } from '../../core/deterministicMath';
import { apcDurability, apcFloor } from '../../data/vehicles';

export class CrossingDurability implements VehicleDurability {
  constructor(private readonly world: SimWorld) {}
  install(id: number, on = true): void {
    const car = this.world.systems.vehicles!.cars.get(id);
    if (!car) throw new Error(`Unknown vehicle ${id}`);
    this.world.systems.vehicles!.durability = this;
    const state = car.entity.vehicle!;
    state.floor = on || undefined;
    if (on) {
      state.stage = this.stageOf(car);
      this.floorAppearance(car);
    }
    car.physics.speedCap = this.world.systems.missions?.controller?.vehicles?.speedCap?.(id) ?? this.speedShare(car);
    car.physics.overspeedDamp = apcFloor.overspeedDamp;
  }
  speedShare(car: Car): number {
    if (!car.entity.vehicle!.floor) return 1;
    let share = apcFloor.speedShare + ((1 - apcFloor.speedShare) * car.entity.health.current) / car.entity.health.max;
    const capMs = vehicleSurfaceCap(this.world, car.entity);
    if (capMs !== undefined) share *= capMs / car.physics.def.topSpeed;
    return share;
  }
  private stageOf(car: Car): number {
    const ratio = car.entity.health.current / car.entity.health.max;
    let stage = 0;
    for (const limit of apcFloor.stages) if (ratio <= limit + 1e-9) stage++;
    return stage;
  }
  private floorAppearance(car: Car): void {
    const state = car.entity.vehicle!;
    // Existing smoke puffs stand in for the heavy-smoke stage; fire and explosions never run in the floor policy.
    state.damage = (state.stage ?? 0) >= 3 ? 'smoking' : 'normal';
    state.explodeAt = null;
  }
  damageState(car: Car): boolean {
    if (!car.entity.vehicle!.floor) return false;
    const state = car.entity.vehicle!;

    // Mission floor: cumulative stages only, each announced once; no smoking/burning/explosion path.
    const stage = this.stageOf(car);
    for (let next = (state.stage ?? 0) + 1; next <= stage; next++)
      this.world.events.emit({ type: 'vehicle.damage-stage', tick: this.world.tick, sourceId: car.entity.id, stage: next });
    state.stage = Math.max(state.stage ?? 0, stage);
    this.floorAppearance(car);
    car.physics.speedCap = this.world.systems.missions?.controller?.vehicles?.speedCap?.(car.entity.id) ?? this.speedShare(car);
    return true;
  }
  private get vehicles() {
    return this.world.systems.vehicles!;
  }
  canDriveAtZero(car: Car): boolean {
    return !!car.entity.vehicle!.floor;
  }
  exitBlocked(car: Car | undefined): boolean {
    return !!car?.entity.vehicle?.floor && !car.entity.vehicle.exitOpen;
  }
  destroyed(car: Car): void {
    car.entity.vehicle!.floor = false;
  }
  beforePhysics(car: Car): void {
    if (car.entity.vehicle!.floor) this.contacts(car);
  }
  absorbCrash(car: Car): boolean {
    if (!car.entity.vehicle!.floor) return false;
    car.crashAt = this.world.tick;
    return true;
  }
  permitsBoarding(car: Car): boolean {
    return !!car.entity.vehicle!.floor;
  }
  contactImpulse(car: Car, impulse: number): void {
    if (car.entity.vehicle!.floor && car.entity.vehicle!.attached.length && impulse / car.physics.def.mass > 0.05)
      this.vehicles.release(car);
  }
  releasedBoarder(car: Car, target: EntitySnapshot, side: number, boarder: boolean): void {
    if (!car.entity.vehicle!.floor || !boarder || target.health.current <= 0) return;
    const p = car.entity.transform,
      id = target.id;

    target.transform.y = (this.world.systems.districts?.groundHeight(target.transform.x, target.transform.z) ?? 0) + 0.7;
    target.infected!.state = 'chase';
    target.infected!.cooldown = Math.max(target.infected!.cooldown, this.world.tick + 120);
    // A real fall has a recovery window. Immediate reattachment while
    // the handbrake slowed the APC made a successful shake-off useless.
    this.world.systems.combat?.damage.apply({
      attackId: this.world.tick,
      actionId: car.entity.archetype,
      sourceId: car.entity.id,
      targetId: id,
      origin: p,
      direction: { x: dSin(p.yaw) * side, z: dCos(p.yaw) * side },
      base: 1,
      multiplier: 1,
      type: 'vehicle',
      knockback: 0.5,
      stagger: 2,
      knockdownTicks: 120,
    });
  }
  clearObstacle(car: Car, obstacle: (typeof this.vehicles.obstacles.items)[number]): void {
    if (!car.entity.vehicle!.floor || !obstacle.body) return;
    const p = car.entity.transform,
      c = dCos(p.yaw),
      s = dSin(p.yaw),
      t = obstacle.body.translation();
    const dx = t.x - p.x,
      dz = t.z - p.z,
      x = dx * c - dz * s,
      localZ = dx * s + dz * c;
    const halfZ = Math.abs(s) * obstacle.halfX + Math.abs(c) * obstacle.halfZ;
    const side = Math.sign(localZ || 1),
      z = side * (car.physics.def.width / 2 + halfZ + 0.1);
    obstacle.body.setTranslation({ x: p.x + x * c + z * s, y: t.y, z: p.z - x * s + z * c }, true);
    const v = obstacle.body.linvel(),
      lateral = v.x * s + v.z * c;
    if (lateral * side < 2) obstacle.body.setLinvel({ x: v.x + s * (side * 2 - lateral), y: v.y, z: v.z + c * (side * 2 - lateral) }, true);
  }
  private contacts(car: Car): void {
    const p = car.entity.transform,
      def = car.physics.def,
      c = dCos(p.yaw),
      s = dSin(p.yaw);
    const ledger = (car.entity.vehicle!.apcContacts ??= { sequence: 0, infected: {} });
    const book = (ledger.obstacles ??= {});
    const seen = new Set<number>();
    const note = (id: number, gap: number): void => {
      seen.add(id);
      let entry = book[id];
      if (gap <= apcFloor.obstacleContactGap) {
        entry ??= book[id] = { contactId: null, separatedAt: null };
        entry.separatedAt = null;
        if (entry.contactId === null) {
          entry.contactId = ++ledger.sequence;
          this.vehicles.apc.apcHit(car, { id }, 'obstacle', entry.contactId, null);
          if (car.physics.speed > 3 && car.entity.vehicle!.attached.length) this.vehicles.release(car);
        }
      } else if (entry && gap >= apcDurability.separation) {
        entry.separatedAt ??= this.world.tick;
        if (this.world.tick - entry.separatedAt >= apcDurability.separationTicks) delete book[id];
      } else if (entry) entry.separatedAt = null;
    };
    // Axis-aligned prop/wreck box against the oriented hull, as in impacts(); the gap is the larger per-axis clearance.
    const boxGap = (x: number, z: number, halfX: number, halfZ: number): number => {
      const dx = x - p.x,
        dz = z - p.z,
        lx = dx * c - dz * s,
        lz = dx * s + dz * c;
      const hx = Math.abs(c) * halfX + Math.abs(s) * halfZ,
        hz = Math.abs(s) * halfX + Math.abs(c) * halfZ;
      return Math.max(Math.abs(lx) - (def.length / 2 + hx), Math.abs(lz) - (def.width / 2 + hz));
    };
    for (const item of this.vehicles.obstacles.items) {
      if ((item.broken && !book[item.entity.id]) || item.airborne) continue;
      note(item.entity.id, item.broken ? Infinity : boxGap(item.entity.transform.x, item.entity.transform.z, item.halfX, item.halfZ));
    }
    for (const wall of this.world.systems.interactables?.walls ?? []) {
      const entity = wall.entityId === undefined ? undefined : this.world.entities.get(wall.entityId);
      if (
        entity?.destructible &&
        entity.health.current > 0 &&
        ['fence', 'crate', 'cone', 'barricade', 'trash-can', 'mailbox'].includes(entity.destructible.kind)
      )
        note(entity.id, boxGap(entity.transform.x, entity.transform.z, wall.halfX, wall.halfZ));
    }
    for (const [id, boxes] of this.vehicles.wrecks) {
      let gap = Infinity;
      for (const b of boxes) gap = Math.min(gap, boxGap(b.x, b.z, b.halfX, b.halfZ));
      note(id, gap);
    }
    // Parked or abandoned cars are wrecks too: sample the hull outline against their chassis.
    for (const other of this.vehicles.cars.values()) {
      if (other === car) continue;
      if (this.world.systems.missions?.controller?.vehicles?.scriptedRam?.(other.entity.id)) continue; // The chase owns its 40-point ram, once.
      let gap = Infinity;
      for (const [lx, lz] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const wx = p.x + (c * lx * def.length) / 2 + (s * lz * def.width) / 2,
          wz = p.z - (s * lx * def.length) / 2 + (c * lz * def.width) / 2;
        gap = Math.min(gap, other.physics.hullDistance(wx, wz));
      }
      note(other.entity.id, gap);
    }
    for (const key of Object.keys(book)) if (!seen.has(Number(key))) delete book[Number(key)];
  }
  pushingProps(car: Car | undefined): boolean {
    return !!car?.entity.vehicle?.floor && car.physics.intent.throttle > 0.5 && !car.physics.intent.brake;
  }
  afterProps(): void {
    const id = this.world.systems.vehicles?.active,
      car = id == null ? undefined : this.world.systems.vehicles?.cars.get(id);
    if (!car?.entity.vehicle?.floor || car.entity.vehicle.scripted) return;
    const body = car.physics.body,
      at = body.translation(),
      q = body.rotation();
    const shell = new RAPIER.Cuboid(car.physics.def.length / 2, 1.5, car.physics.def.width / 2);
    const center = {
      x: at.x + 0.3 * 2 * (q.x * q.y - q.w * q.z),
      y: at.y + 0.3 * (1 - 2 * (q.x * q.x + q.z * q.z)),
      z: at.z + 0.3 * 2 * (q.y * q.z + q.w * q.x),
    };
    const yaw = car.physics.transform.yaw,
      c = dCos(yaw),
      s = dSin(yaw);
    for (const item of this.world.systems.props!.items) {
      if (
        item.fixed ||
        item.braced ||
        !item.body.isEnabled() ||
        car.physics.hullDistance(item.pose.p[0], item.pose.p[2]) > item.radius + 0.5
      )
        continue;
      const contact = item.collider.contactShape(shell, center, q, 0);
      if (!contact || contact.distance >= -0.001) continue;
      const t = item.body.translation(),
        dx = t.x - at.x,
        dz = t.z - at.z,
        x = dx * c - dz * s,
        z = dx * s + dz * c;
      const side = Math.sign(z || 1),
        edge = side * (car.physics.def.width / 2 + dHypot3(item.half[0], item.half[1], item.half[2]) + 0.04);
      item.body.setTranslation({ x: at.x + x * c + edge * s, y: t.y, z: at.z - x * s + edge * c }, true);
      this.world.systems.props!.mirror(item);
    }
  }
}

/** Scene Lab installs the same level-owned policy without constructing a campaign mission. */
export function installVehicleDurability(world: SimWorld, id: number, on = true): void {
  new CrossingDurability(world).install(id, on);
}

/** The serialized floor mark belongs to the crossing policy; older saves retain the same field path. */
declare module '../../sim/vehicles/types' {
  interface VehicleState {
    floor?: boolean;
  }
}
