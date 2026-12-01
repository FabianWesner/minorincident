/**
 * Encounter kit: queued door emergence and the director slots a level holds for it. A queued entry emerges only from a
 * door outside the camera frame and at least `exclusionM` from the courier; once spawned it records where and when.
 */
import type { SpawnDirector } from '../../ai/SpawnDirector';
import type { Point } from '../../npc/types';
import type { SimWorld } from '../../world/SimWorld';

/** A door may release a queued infected: fully off screen and at least `exclusionM` from the courier at `courier`. */
export function doorUsable(director: SpawnDirector, door: Point, courier: Point, exclusionM: number): boolean {
  return director.offscreen(door) && Math.hypot(door.x - courier.x, door.z - courier.z) >= exclusionM;
}

/** Bookkeeping for a queued entry that just emerged as infected `id`. */
export function recordEmergence(world: SimWorld, q: { id: number; at?: number; x?: number; z?: number; seen?: boolean }, id: number): void {
  const e = world.entities.get(id)!;
  q.id = id;
  q.at = world.tick;
  q.x = e.transform.x;
  q.z = e.transform.z;
  q.seen = !world.infected!.director.offscreen(e.transform);
}

/** Director slots held by one level for its queued cohorts (adds only its own share to `director.reserved`). */
export class SlotReservation {
  private held = 0;
  constructor(private readonly director: () => SpawnDirector | undefined) {}
  /** Hold exactly `count` slots. */
  hold(count: number): void {
    this.director()!.reserved += count - this.held;
    this.held = count;
  }
  /** Give every held slot back (level dispose). */
  release(): void {
    const director = this.director();
    if (director) director.reserved -= this.held;
    this.held = 0;
  }
}
