import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { Point } from '../npc/types';
import { looseSlotOffset } from '../outbreak/groupNature';
import type { FormationPlan, TrailFormation } from './types';

/**
 * Follower formation geometry: the leader heading, the shared three-column rows behind a leader, the courier's walked
 * trail and the slots placed on it, and lane columns. Every follower slot (survivors, the follower controller, the
 * companion's escort shoulder) is computed from here.
 */

/** Heading of the leader: its velocity when moving, otherwise its facing. */
export function leaderHeading(yaw: number, velocity?: Point): Point {
  const speed = velocity ? dHypot(velocity.x, velocity.z) : 0;
  return speed > 0.8 ? { x: velocity!.x / speed, z: velocity!.z / speed } : { x: dCos(yaw), z: -dSin(yaw) };
}

/** Distance behind the leader of a follower slot (rows of three, 1.2 m apart). */
export function formationBack(slot: number): number {
  return 2.3 + Math.floor(slot / 3) * 1.2;
}

/** Three-column follower formation behind the leader, loosened per slot into a
 * cluster of pairs. Scripted staging/travel passes false to retain authored targets. */
export function formationSlot(leader: Point, heading: Point, slot: number, natural = true): Point {
  const loose = natural ? looseSlotOffset(slot) : { back: 0, side: 0 },
    back = formationBack(slot) + loose.back,
    side = ((slot % 3) - 1) * 1.2 + loose.side;
  return { x: leader.x - heading.x * back - heading.z * side, z: leader.z - heading.z * back + heading.x * side };
}

/** Slot `slot` of three-column rows behind `leader` on `heading`, rear rows compressed per the plan. */
export function rowsSlot(
  leader: Point,
  heading: Point,
  slot: number,
  plan: Pick<FormationPlan, 'natural' | 'compressAfterRows' | 'compressM'>,
): Point {
  const target = formationSlot(leader, heading, slot, plan.natural);
  if (plan.compressAfterRows !== undefined) {
    const compressed = Math.max(0, Math.floor(slot / 3) - plan.compressAfterRows) * (plan.compressM ?? 0);
    target.x += heading.x * compressed;
    target.z += heading.z * compressed;
  }
  return target;
}

/** A lane column: lanes `laneM` apart across `leader`, ranks `rowM` behind it. */
export function columnSlot(leader: Point, lane: number, rank: number, rowM: number, laneM: number): Point {
  return { x: leader.x - rank * rowM, z: leader.z + (lane - 1) * laneM };
}

/** The courier's recent walked line, newest last (transient), recorded once per tick by `Followers.observeCourier`.
 * Trail formations, the companion's escort shoulder and a companion whose grid route failed read it. Every point has a
 * sequence number (`seq`, never reused): a reader that starts later (a trail formation) passes `since` and sees only
 * the points recorded from then on. */
export class CourierTrail {
  readonly points: Point[] = [];
  /** Sequence number of `points[0]` (points shifted out or cleared before it). */
  private dropped = 0;
  /** Records the courier at `at`: a new point every `stepM`, cleared after a jump of more than `resetM`. */
  record(at: Point, spec: { stepM: number; resetM: number; cap: number }): void {
    const last = this.points.at(-1),
      d = last ? dHypot(at.x - last.x, at.z - last.z) : Infinity;
    if (last && d < spec.stepM) return;
    if (last && d > spec.resetM) this.clear();
    this.push(at, spec.cap);
  }
  /** Starts a reader's window at `at` (the courier now): records her exact position as a point (clearing the trail
   * after a jump of more than `resetM`) and returns its sequence number, so later points are spaced from it. */
  mark(at: Point, spec: { resetM: number; cap: number }): number {
    const last = this.points.at(-1),
      d = last ? dHypot(at.x - last.x, at.z - last.z) : Infinity;
    if (last && d > spec.resetM) this.clear();
    if (!last || d > 1e-9) this.push(at, spec.cap);
    return this.newest();
  }
  private push(at: Point, cap: number): void {
    this.points.push({ x: at.x, z: at.z });
    if (this.points.length > cap) {
      this.points.shift();
      this.dropped++;
    }
  }
  clear(): void {
    this.dropped += this.points.length;
    this.points.length = 0;
  }
  /** Sequence number of the newest point (of the next one while the trail is empty). */
  newest(): number {
    return this.dropped + Math.max(0, this.points.length - 1);
  }
  /** Index into `points` of sequence number `since` (0 when it was dropped). */
  private first(since: number): number {
    return Math.max(0, since - this.dropped);
  }
  /** The point `distanceBack` metres back along the walked trail from `from` (the courier), `side` metres to its left,
   * on points from sequence `since` on; `centre` receives the point on the trail itself. Null while the trail is too
   * short. */
  point(from: Point, distanceBack: number, side: number, centre?: Point, since = 0): Point | null {
    let back = distanceBack,
      ahead: Point = from;
    for (let i = this.points.length - 1; i >= this.first(since); i--) {
      const at = this.points[i],
        length = dHypot(ahead.x - at.x, ahead.z - at.z);
      if (length > 1e-6 && length >= back) {
        const dx = (ahead.x - at.x) / length,
          dz = (ahead.z - at.z) / length,
          x = ahead.x - dx * back,
          z = ahead.z - dz * back;
        if (centre) {
          centre.x = x;
          centre.z = z;
        }
        return { x: x - dz * side, z: z + dx * side };
      }
      back -= length;
      ahead = at;
    }
    return null;
  }
  /** The trail point `aheadPoints` points past the one nearest `at` within `withinM` (she fit through there), or null
   * when `at` is off the trail. */
  ahead(at: Point, withinM: number, aheadPoints: number): Point | null {
    let best = -1,
      distance = withinM;
    for (let i = 0; i < this.points.length; i++) {
      const d = dHypot(this.points[i].x - at.x, this.points[i].z - at.z);
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
    return best < 0 ? null : this.points[Math.min(this.points.length - 1, best + aheadPoints)];
  }
  /** The last walked step on points from sequence `since` on (`fallback`, the courier's velocity, while there is none). */
  walked(fallback: Point, since = 0): Point {
    const n = this.points.length;
    if (n - this.first(since) < 2) return fallback;
    const previous = this.points[n - 2],
      newest = this.points[n - 1];
    return { x: newest.x - previous.x, z: newest.z - previous.z };
  }
}

/** Slot `slot` of a trail formation behind `from` (null while the trail is too short for it). */
export function trailSlot(trail: CourierTrail, from: Point, spec: TrailFormation, slot: number, centre?: Point, since = 0): Point | null {
  const loose = spec.natural ? looseSlotOffset(slot) : { back: 0, side: 0 },
    row = Math.floor(slot / 3),
    compressed = spec.compressAfterRows !== undefined ? Math.max(0, row - spec.compressAfterRows) * (spec.compressM ?? 0) : 0;
  return trail.point(
    from,
    spec.firstM + row * spec.rowM + loose.back - compressed,
    ((slot % 3) - 1) * spec.sideM + loose.side,
    centre,
    since,
  );
}
