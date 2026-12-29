import type { Vec2 } from '../../core/maths';
import type { InputFrame, Scheme } from '../../core/InputFrame';
import { action } from '../../data/actions/catalog';
import { minigun } from '../../data/minigun';
import type { SimWorld } from '../root/SimWorld';
import { Minigun, type MinigunSnapshot } from './Minigun';
import { minigunRound } from './MountedGun';
import { Rng } from '../../core/Rng';
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';

/** Where the gun's pivot sits on the hull, metres in the vehicle frame (forward along the heading, left of it, above the transform). */
export interface VehicleGunMount {
  forwardM: number;
  leftM: number;
  /** Pivot height above the vehicle transform. */ upM: number;
}
export interface VehicleGunSnapshot extends MinigunSnapshot {
  rounds: number;
  kills: number;
}
/**
 * A rotary minigun bolted to a vehicle's roof and fired by its driver (a vehicle weapon, not a carried one: no rack slot, no weapon
 * key). The driver keeps the car controls; the fire button (LMB: InputSystem.setVehicleGun keeps the mouse out of the hold-LMB
 * steering scheme while a gun vehicle is driven, PO 2026-12-17; the touch LEFT
 * button) spins the barrels up and fires along the aim: toward the cursor's ground point, else straight ahead. Spin, heat and
 * the lock-out are the deck gun's `Minigun`; every round is the deck gun's `minigunRound` (same action, damage, tracers and noise).
 */
export class VehicleGun {
  readonly gun = new Minigun();
  /** Unit aim direction on the ground plane (sim axes). */
  readonly aim: Vec2 = { x: 1, z: 0 };
  /** Barrel pitch in radians, derived from the target on the aimed bearing. */
  elevation = 0;
  /** Pivot in world metres, refreshed every tick from the vehicle. */
  readonly pivot = { x: 0, y: 0, z: 0 };
  /** Rounds fired and infected killed by them (level statistics). */
  rounds = 0;
  kills = 0;
  trigger = false;
  private attackId = 2_000_000;
  constructor(
    private readonly world: SimWorld,
    readonly carId: number,
    readonly mount: VehicleGunMount,
  ) {
    this.place();
  }
  /** The courier drives the carrying vehicle, alive and not in a story beat. */
  manned(): boolean {
    const w = this.world;
    return w.systems.vehicles?.active === this.carId && (w.entities.get(1)?.health.current ?? 0) > 0 && !w.storyLock;
  }
  get heat(): number {
    return this.gun.heat;
  }
  get locked(): boolean {
    return this.gun.locked;
  }
  /** Muzzle in world metres for the current aim and elevation. */
  muzzle(): { x: number; y: number; z: number } {
    const reach = dCos(this.elevation) * minigun.muzzleForwardM;
    return {
      x: this.pivot.x + this.aim.x * reach,
      y: this.pivot.y + dSin(this.elevation) * minigun.muzzleForwardM,
      z: this.pivot.z + this.aim.z * reach,
    };
  }
  private place(): void {
    const car = this.world.systems.vehicles?.cars.get(this.carId);
    if (!car) return;
    const t = car.entity.transform,
      c = dCos(t.yaw),
      s = dSin(t.yaw);
    // Heading (cos yaw, -sin yaw); its left is (-sin yaw, -cos yaw).
    this.pivot.x = t.x + c * this.mount.forwardM - s * this.mount.leftM;
    this.pivot.z = t.z - s * this.mount.forwardM - c * this.mount.leftM;
    this.pivot.y = t.y + this.mount.upM;
  }
  /** Combat phase, once per tick: follow the hull, aim, spin/heat and the rounds it releases. */
  update(input: InputFrame, scheme: Scheme): void {
    const w = this.world,
      car = w.systems.vehicles?.cars.get(this.carId);
    if (!car) return;
    this.place();
    const manned = this.manned();
    const point = manned ? input.aimPoint : undefined,
      dx = point ? point.x - this.pivot.x : dCos(car.entity.transform.yaw),
      dz = point ? point.z - this.pivot.z : -dSin(car.entity.transform.yaw),
      length = dHypot(dx, dz);
    if (length > 1e-6) {
      this.aim.x = dx / length;
      this.aim.z = dz / length;
    }
    this.trigger = manned && scheme !== 'mouse-only' && (input.left.down || input.left.held);
    const rounds = this.gun.step(this.trigger && !worldFlag(w, 'hostilesCalmed'));
    if (!rounds) return;
    const id = ++this.attackId,
      spread = (action(minigun.actionId).spread * Math.PI) / 180,
      angle = dAtan2(this.aim.z, this.aim.x) + (new Rng(w.seed, `vehicle-gun:${id}`).next() - 0.5) * spread;
    this.rounds++;
    // The carrying hull and its seated crew are never in the line of fire.
    const crew = new Set([this.carId, ...(car.entity.vehicle?.passengers ?? []).map(p => p.id)]);
    const target = minigunRound(
      w,
      id,
      this.pivot,
      angle,
      minigun.muzzleForwardM,
      elevation => {
        this.elevation = elevation;
        return this.muzzle();
      },
      crew,
    );
    if (target?.infected && target.health.current <= 0) this.kills++;
  }
  snapshot(): VehicleGunSnapshot {
    return { ...this.gun.snapshot(), rounds: this.rounds, kills: this.kills };
  }
  /** Checkpoint reload: heat and statistics come back, the barrels start still. */
  restore(s: VehicleGunSnapshot): void {
    this.gun.restore(s);
    this.rounds = s.rounds;
    this.kills = s.kills;
    this.trigger = false;
  }
}

/** The level's minigun whose barrel whir follows the live spin (spin-up and spin-down are heard, 0.5 s up, 1.2 s down): the manned
 * deck gun, else a vehicle's roof gun (never both in one level). */
export function levelMinigun(world: SimWorld): { gun: Minigun; at: { x: number; y: number; z: number } } | null {
  const deck = world.systems.mountedGun,
    roof = world.systems.vehicleGun;
  return deck ? { gun: deck.gun, at: deck.placement } : roof ? { gun: roof.gun, at: roof.pivot } : null;
}
