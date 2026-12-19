/**
 * Personal space of a resting band. Followers of a standing courier walk up to her along their own line and stop at
 * their slot's distance, so a group arriving from one side stops shoulder to shoulder (nearest neighbour 0.7 m: a clump).
 * A resting follower with a groupmate inside `nearM` takes a slow step away from it, staying inside the band around her.
 * Nothing pulls it back while she stands, so the group settles as a loose cluster and stays there. Pure, deterministic.
 */
import { dHypot } from '../../core/deterministicMath';
import type { Point } from '../npc/types';

export const personalSpace = {
  /** A groupmate closer than this is too close (m). */
  nearM: 1.4,
  /** Length of one step away (m) and its pace (m/s). */
  stepM: 0.5,
  stepMs: 0.9,
  /** The step keeps the follower this far from the courier (m). */
  minM: 2,
  maxM: 6.5,
} as const;

const step = { x: 0, z: 0 };
/**
 * Where a resting follower at `me` steps to make room, or null when nobody is too close or no step stays inside the
 * band around `courier`. `others`: the groupmates near it. Returns a shared scratch point: read it at once.
 */
export function roomStep(me: Point, others: readonly Point[], courier: Point): Point | null {
  let ax = 0,
    az = 0,
    crowded = false;
  for (const o of others) {
    const dx = me.x - o.x,
      dz = me.z - o.z,
      d = dHypot(dx, dz);
    if (d >= personalSpace.nearM) continue;
    crowded = true;
    // Two bodies on one spot part along a fixed axis.
    if (d < 1e-6) ax += 1;
    else {
      const weight = (personalSpace.nearM - d) / d;
      ax += dx * weight;
      az += dz * weight;
    }
  }
  const length = dHypot(ax, az);
  if (!crowded || length < 1e-6) return null;
  step.x = me.x + (ax / length) * personalSpace.stepM;
  step.z = me.z + (az / length) * personalSpace.stepM;
  const from = dHypot(step.x - courier.x, step.z - courier.z);
  if (from < personalSpace.minM || from > personalSpace.maxM) {
    // Keep the sideways part of the step only: slide along the band instead of leaving it.
    const rx = (me.x - courier.x) / (dHypot(me.x - courier.x, me.z - courier.z) || 1),
      rz = (me.z - courier.z) / (dHypot(me.x - courier.x, me.z - courier.z) || 1),
      radial = (ax / length) * rx + (az / length) * rz,
      tx = ax / length - radial * rx,
      tz = az / length - radial * rz,
      t = dHypot(tx, tz);
    if (t < 0.3) return null;
    step.x = me.x + (tx / t) * personalSpace.stepM;
    step.z = me.z + (tz / t) * personalSpace.stepM;
    const slid = dHypot(step.x - courier.x, step.z - courier.z);
    if (slid < personalSpace.minM || slid > personalSpace.maxM) return null;
  }
  return step;
}
