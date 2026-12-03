/**
 * Authored moving clearance volumes and their occupants. Owners publish hull dimensions, passenger IDs and numeric
 * body envelopes; queries always test the current entity poses with the same circle-versus-expanded-OBB algorithm.
 */
import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from './types';
import type { Point } from './solidTypes';

export interface FootprintDimensions {
  humanoidM: number;
  quadrupedM: number;
  seatOffsetMaxM: number;
}
export interface ClearanceVolume {
  length: number;
  width: number;
  marginM: number;
}
/** An animation envelope includes a seated pose's offset from its physical root. */
export function clearanceFootprint(e: EntitySnapshot, dimensions: FootprintDimensions, exactRadius?: number): number {
  if (exactRadius !== undefined) return exactRadius;
  const c = e.civilian,
    seat = c?.schedule?.[c.scheduleStep ?? 0]?.seat;
  const offset =
    seat && c?.activityUntil && (c.state === 'calm' || c.state === 'alarmed') ? dHypot(seat.x - e.transform.x, seat.z - e.transform.z) : 0;
  return Math.max(
    e.combat?.radius ?? 0.35,
    (c?.pet || e.companion || /\.(dog|cat)/.test(e.archetype) ? dimensions.quadrupedM : dimensions.humanoidM) +
      (offset <= dimensions.seatOffsetMaxM ? offset : 0),
  );
}

/** Circle against the expanded rendered OBB, using the same +Y yaw as vehicle transforms. */
export function overlapsClearanceVolume(
  t: { x: number; z: number; yaw: number },
  volume: ClearanceVolume,
  at: { x: number; z: number },
  radius: number,
): boolean {
  const dx = at.x - t.x,
    dz = at.z - t.z,
    bound = (volume.length + volume.width) / 2 + volume.marginM + radius;
  if (Math.abs(dx) > bound || Math.abs(dz) > bound) return false;
  const c = dCos(t.yaw),
    s = dSin(t.yaw);
  return (
    dHypot(
      Math.max(0, Math.abs(dx * c - dz * s) - volume.length / 2 - volume.marginM),
      Math.max(0, Math.abs(dx * s + dz * c) - volume.width / 2 - volume.marginM),
    ) < radius
  );
}

export class ClearanceVolumes {
  readonly hulls = new Map<number, ClearanceVolume>();
  readonly passengers = new Map<number, number>();
  readonly actorRadii = new Map<number, number>();
  footprint: FootprintDimensions = { humanoidM: 0, quadrupedM: 0, seatOffsetMaxM: 0 };
  constructor(private readonly world: SimWorld) {}
  setPassenger(actorId: number, hullId: number): void {
    this.passengers.set(actorId, hullId);
  }
  clearPassengers(): void {
    this.passengers.clear();
  }
  /** Hidden occupants can overlap their supporting hull; pending admissions have no support yet. */
  support(e: EntitySnapshot): number | undefined {
    return e.hidden && !e.pendingAdmission ? this.passengers.get(e.id) : undefined;
  }
  clear(at: Point, radius: number, e: EntitySnapshot | undefined): boolean {
    if (!e || e.passengerOf !== undefined || e.attachedTo !== undefined || this.support(e) !== undefined) return true;
    if (!this.hulls.size) return true;
    radius = Math.max(radius, clearanceFootprint(e, this.footprint, this.actorRadii.get(e.id)));
    for (const [id, volume] of this.hulls) {
      const hull = this.world.entities.get(id);
      if (!hull || hull.hidden) continue;
      if (overlapsClearanceVolume(hull.transform, volume, at, radius)) return false;
    }
    return true;
  }
  reset(): void {
    this.hulls.clear();
    this.passengers.clear();
    this.actorRadii.clear();
    this.footprint = { humanoidM: 0, quadrupedM: 0, seatOffsetMaxM: 0 };
  }
}
