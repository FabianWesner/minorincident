import { MathUtils } from 'three';
import { TICKS_PER_SECOND, type Vec2 } from '../../../core/maths';
import type { StagedHero } from '../../../render/levelView';
import type { EntitySnapshot } from '../../../sim/world/types';

// Inside the gap between the gate posts, clear of the two signs.
const west = 65.2,
  east = 66.55,
  apron = -10.52;
const enterDistance = 3.6;
const trot = 3.8,
  catchUp = 6.4,
  stopDistance = 0.39;
const turnToFace = 0.56;
const sideOffset = 0.79,
  pavementOffset = 1.63;
const rootHeight = 0.3;
const waitForFooting = 32; // match the courier's step back from the sill

/** The live dog can reach the gate well after both actors are in place.
 * Intercept only the last few strides. Keep the mark until input unlocks,
 * then trot back to the live follower even when the line was skipped. */
export class ParcelCompanion {
  readonly stages = new Map<number, StagedHero>();
  private lastTick = -1;
  private watchingAt = -Infinity;

  update(tick: number, pet: EntitySnapshot | undefined, courier?: Vec2) {
    const last = pet && this.stages.get(pet.id);
    const elapsed = tick - this.lastTick;
    this.lastTick = tick;
    this.stages.clear();
    if (!pet?.companion || pet.companion.riding || pet.hidden || (!courier && !last) || elapsed < 0) return;
    const live = pet.transform;
    // On early release let the courier finish her backward step before
    // the dog crosses behind her. Their paths would otherwise intersect.
    if (courier) this.watchingAt = tick;
    else if (last && tick - this.watchingAt <= waitForFooting) {
      this.stages.set(pet.id, { ...last, speed: 0 });
      return;
    }
    // At the west edge, leave an extra half step so the pack clears
    // the courier in profile even when the camera looks along the gate.
    const x = courier ? MathUtils.clamp(courier.x - sideOffset, west, east) : live.x;
    const z = courier ? Math.max(apron, courier.z + pavementOffset) + Math.max(0, west - courier.x) : live.z;
    if (Math.hypot(x - live.x, z - live.z) > enterDistance) return;
    if (last && elapsed === 0) {
      this.stages.set(pet.id, last);
      return;
    }
    const p = last ?? live;
    const dx = x - p.x,
      dz = z - p.z,
      remaining = Math.hypot(dx, dz);
    if (!courier && remaining > enterDistance) return;
    const dt = (last ? elapsed : 1) / TICKS_PER_SECOND;
    const speed = courier ? trot * Math.min(1, Math.sqrt(remaining / stopDistance)) : catchUp;
    const travel = Math.min(remaining, speed * dt);
    if (!courier && travel === remaining) return;
    const fraction = remaining ? travel / remaining : 1;
    const facing = courier ? Math.atan2(z - courier.z, Math.max(0.45, courier.x - x)) : live.yaw;
    this.stages.set(pet.id, {
      x: p.x + dx * fraction,
      z: p.z + dz * fraction,
      y: live.y - rootHeight,
      yaw: remaining > turnToFace ? -Math.atan2(dz, dx) : facing,
      speed: travel / dt,
      distance: (last?.distance ?? pet.motion?.distance ?? 0) + travel,
    });
  }
}
