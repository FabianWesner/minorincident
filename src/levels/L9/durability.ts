import { levelNine } from './index';
import { levelNinePresentation } from './presentation';
import { clearHullObstacle, clearHullProps } from '../../sim/vehicles/heavyHull';
/** L9 owns the mission APC durability floor. Its numeric stage and speed calculations run through the
 * declared vehicle durability seam; ordinary vehicles keep the shared damage and driving behavior. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Car } from '../../sim/vehicles/types';
import type { LevelVehiclePolicy } from '../../sim/level/level';
import { vehicleSurfaceCap } from '../../sim/vehicles/vehicleSurface';
import type { EntitySnapshot } from '../../sim/world/types';
import { dCos, dSin } from '../../core/deterministicMath';
import { armouredContacts, vehicleOverspeedDamp } from '../../data/vehicles';
/** Crossing-owned floor, stage and obstacle contact tuning. */
export const crossingVehicleTuning = {
  speedScale: 0.6,
  obstacleContactGap: 0.1,
  stages: [0.75, 0.5, 0.25, 0] as const,
} as const;

export class CrossingDurability {
  constructor(private readonly world: SimWorld) {}
  vehiclePolicy(): Pick<LevelVehiclePolicy, 'install' | 'pushingProps' | 'afterProps' | 'canDriveAtZero' | 'exitBlocked' | 'destroyed' | 'beforePhysics' | 'absorbCrash' | 'permitsBoarding' | 'contactImpulse' | 'releasedBoarder' | 'clearObstacle' | 'speedScale' | 'damageState'> {
    return crossingVehiclePolicy(() => this);
  }
  install(id: number, on = true): void {
    const car = this.world.systems.vehicles!.cars.get(id);
    if (!car) throw new Error(`Unknown vehicle ${id}`);
    const state = car.entity.vehicle!;
    state.floor = on || undefined;
    if (on) {
      state.stage = this.stageOf(car);
      this.floorAppearance(car);
    }
    car.physics.overspeedDamp = vehicleOverspeedDamp;
  }
  speedScale(car: Car): number {
    if (!car.entity.vehicle!.floor) return 1;
    let share = crossingVehicleTuning.speedScale + ((1 - crossingVehicleTuning.speedScale) * car.entity.health.current) / car.entity.health.max;
    const capMs = vehicleSurfaceCap(this.world, car.entity);
    if (capMs !== undefined) share *= capMs / car.physics.def.topSpeed;
    return share;
  }
  private stageOf(car: Car): number {
    const ratio = car.entity.health.current / car.entity.health.max;
    let stage = 0;
    for (const limit of crossingVehicleTuning.stages) if (ratio <= limit + 1e-9) stage++;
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
    clearHullObstacle(car, obstacle);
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
      if (gap <= crossingVehicleTuning.obstacleContactGap) {
        entry ??= book[id] = { contactId: null, separatedAt: null };
        entry.separatedAt = null;
        if (entry.contactId === null) {
          entry.contactId = ++ledger.sequence;
          this.vehicles.apc.apcHit(car, { id }, 'obstacle', entry.contactId, null);
          if (car.physics.speed > 3 && car.entity.vehicle!.attached.length) this.vehicles.release(car);
        }
      } else if (entry && gap >= armouredContacts.separation) {
        entry.separatedAt ??= this.world.tick;
        if (this.world.tick - entry.separatedAt >= armouredContacts.separationTicks) delete book[id];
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
    clearHullProps(this.world, car);
  }
}

export function crossingVehiclePolicy(
  owner: () => CrossingDurability,
  speedScale: (car: Car) => number | undefined = car => owner().speedScale(car),
): Pick<LevelVehiclePolicy, 'install' | 'pushingProps' | 'afterProps' | 'canDriveAtZero' | 'exitBlocked' | 'destroyed' | 'beforePhysics' | 'absorbCrash' | 'permitsBoarding' | 'contactImpulse' | 'releasedBoarder' | 'clearObstacle' | 'speedScale' | 'damageState'> {
  return {
    install: (id, on) => owner().install(id, on),
    pushingProps: car => owner().pushingProps(car),
    afterProps: () => owner().afterProps(),
    canDriveAtZero: car => owner().canDriveAtZero(car),
    exitBlocked: car => owner().exitBlocked(car),
    destroyed: car => owner().destroyed(car),
    beforePhysics: car => owner().beforePhysics(car),
    absorbCrash: car => owner().absorbCrash(car),
    permitsBoarding: car => owner().permitsBoarding(car),
    contactImpulse: (car, impulse) => owner().contactImpulse(car, impulse),
    releasedBoarder: (car, target, side, boarder) => owner().releasedBoarder(car, target, side, boarder),
    clearObstacle: (car, obstacle) => owner().clearObstacle(car, obstacle),
    speedScale,
    damageState: car => owner().damageState(car),
  };
}

/** Scene Lab installs the same level-owned policy without constructing a campaign mission. */
export function installVehicleDurability(world: SimWorld, id: number, on = true): void {
  const install = world.systems.missions?.controller?.vehicles?.install;
  if (install) {
    install(id, on);
    return;
  }
  // Bare vehicle fixtures retain their rules/hooks and use the owning package's presentation seams.
  world.level = {
    ...(world.level ?? levelNine), rules: world.rules, hooks: world.hooks,
    presentation: { ...world.level?.presentation, vehicle: { ...world.level?.presentation?.vehicle, ...levelNinePresentation.vehicle } },
  };
  const owner = new CrossingDurability(world);
  owner.install(id, on);
  world.systems.vehicles!.installToolPolicy(owner.vehiclePolicy());
}

/** The serialized floor mark belongs to the crossing policy; older saves retain the same field path. */
declare module '../../sim/vehicles/types' {
  interface VehicleState {
    floor?: boolean;
  }
}
