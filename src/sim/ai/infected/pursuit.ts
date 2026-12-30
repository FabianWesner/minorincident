/**
 * Flanking of the human brain: a few chasers come at the courier from the side instead of all down one line.
 * A flanker aims at a point beside her, offset across ITS OWN line to her (not across her heading), so every step still
 * closes the distance (at worst 0.87 of a straight step). The rules that keep it a threat (the first attempt, pursuit
 * lines, ran beside a courier of its own pace and never struck; qa:threat L2 kiting flag):
 *  - only one infected in `oneIn` is a flanker at all (its identity decides, for life), and at most `maxAtOnce` flank
 *    the same target at a time;
 *  - only a body at least `advantageMs` faster than she moves flanks: one that cannot gain on her runs straight;
 *  - it flanks only between `commitM` and `farM` from her and for at most `maxTicks` per chase; inside `commitM`, or
 *    when the time is up, it commits: straight at her, as every chaser did before, until the chase ends.
 * Speeds, reach and attack timing are untouched. Pure functions over plain state, deterministic maths.
 */
import { dAtan2, dCos, dHypot, dLog, dSin } from '../../../core/deterministicMath';
import { goldenAngle, phaseOf, sideOf, type AgentIdentity } from '../../../core/agent';

export const flank = {
  oneIn: 4,
  maxAtOnce: 2,
  advantageMs: 0.6,
  commitM: 4.5,
  /** The side offset is full `fadeM` beyond `commitM` and nothing at it: no jump when the flanker commits. */
  fadeM: 0.75,
  farM: 16,
  /** Under 3 m, so a flank point out of straight view still follows the shared courier flow field (routing.ts). */
  sideM: 2.8,
  maxTicks: 180,
} as const;

/** Whether this infected is a flanker (for life). */
export function isFlanker(agent: AgentIdentity): boolean {
  return phaseOf(agent, flank.oneIn) === 0;
}

/** Whether a flanker `distance` metres from a target moving at `targetMs` may flank now (`flankedTicks`: how long it has
 * flanked in this chase; `others`: how many others flank the same target). */
export function mayFlank(distance: number, runMs: number, targetMs: number, flankedTicks: number, others: number): boolean {
  return (
    distance > flank.commitM &&
    distance <= flank.farM &&
    runMs - targetMs >= flank.advantageMs &&
    flankedTicks < flank.maxTicks &&
    others < flank.maxAtOnce
  );
}

const aim = { x: 0, z: 0 };
/** The flank point of `agent` at `from` for a target at `to`: beside her, across the chaser's own line, on its own side.
 * Returns a shared scratch point: read it before the next call. */
export function flankAim(agent: AgentIdentity, from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number } {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    distance = dHypot(dx, dz) || 1,
    strength = Math.max(0, Math.min(1, (distance - flank.commitM) / flank.fadeM)),
    side = sideOf(agent) * flank.sideM * strength;
  aim.x = to.x - (dz / distance) * side;
  aim.z = to.z + (dx / distance) * side;
  return aim;
}

/** Surround ring: around a courier who stands or moves slowly, every chaser closes on its own golden-angle bearing around
 * her instead of all arriving down one line. A body spirals inward on that bearing (the angle left to turn is spread over
 * the log of the remaining radial distance), so its distance to her still falls every step; inside `commitM` it runs
 * straight at her along the bearing it reached. A running courier keeps the ordinary chase and `flank`. */
export const ring = {
  /** At or above this courier speed the ordinary chase / flank applies. */
  slowMs: 1.5,
  /** Furthest distance at which the ring guides a chaser; beyond it the chaser closes straight. */
  farM: 16,
  /** Inside this distance every chaser commits straight in. */
  commitM: 3.5,
  /** Maximum tangential/radial ratio for a standing courier: radial closing never falls below 1/sqrt(1 + maxTan^2) of the step. */
  maxTan: 3.2,
  /** A slow moving courier still needs every chaser to gain on her: net radial closing floor (m/s) used to lower maxTan. */
  closeMs: 0.75,
  /** Steering look-ahead along the ring heading (m). */
  lookAheadM: 2.5,
} as const;

/** Tangential/radial cap for a chaser of speed `runMs` against a courier moving at `targetMs`: at most `ring.maxTan`,
 * lower while she moves slowly so its inward component still beats her pace by at least `ring.closeMs`. */
export function ringMaxTan(runMs: number, targetMs: number): number {
  const need = (targetMs + ring.closeMs) / Math.max(0.01, runMs);
  if (need >= 1) return 0;
  return Math.min(ring.maxTan, Math.sqrt((1 / (need * need)) - 1));
}

/** Bearing of this infected's ring slot around the target, from its stable spawn key (golden-angle spread). */
export function ringSlot(agent: AgentIdentity): number {
  return goldenAngle(agent) % (Math.PI * 2);
}

/** One that circles: a slow arc about her at arm's length and a half, the face on her, until its time is up and it rushes. It
 * only does so while another one holds her front, so nobody gains a rest by it. */
export const prowl = {
  /** Begins and lasts within these distances (m). */
  fromM: 3.4,
  toM: 7.5,
  radiusM: 4.8,
  speedMs: 1.9,
  ticks: 96,
  /** Not again for this long, and never more than so many at once. */
  restTicks: 480,
  maxAtOnce: 2,
} as const;

const prowlPoint = { x: 0, z: 0 };
/** The next point of the arc, always round the same way. Returns a shared scratch point. */
export function prowlAim(from: { x: number; z: number }, her: { x: number; z: number }, agent: AgentIdentity): { x: number; z: number } {
  const dx = from.x - her.x,
    dz = from.z - her.z,
    d = dHypot(dx, dz) || 1,
    a = dAtan2(dz, dx) + sideOf(agent) * 0.35,
    r = d + Math.max(-0.5, Math.min(0.5, prowl.radiusM - d));
  prowlPoint.x = her.x + dCos(a) * r;
  prowlPoint.z = her.z + dSin(a) * r;
  return prowlPoint;
}

const ringPoint = { x: 0, z: 0 };
/** Point this chaser runs at on a slow courier's ring: straight at her inside `commitM`, else `lookAheadM` along the
 * inward spiral toward its slot. Returns a shared scratch point: read it before the next call. */
export function ringAim(
  agent: AgentIdentity,
  from: { x: number; z: number },
  to: { x: number; z: number },
  maxTan: number = ring.maxTan,
  bearing?: number,
): { x: number; z: number } {
  const dx = from.x - to.x,
    dz = from.z - to.z,
    distance = dHypot(dx, dz);
  if (distance <= ring.commitM || distance <= 1e-6) {
    ringPoint.x = to.x;
    ringPoint.z = to.z;
    return ringPoint;
  }
  const slot = bearing ?? ringSlot(agent),
    sx = dCos(slot),
    sz = dSin(slot),
    ux = dx / distance,
    uz = dz / distance,
    delta = dAtan2(ux * sz - uz * sx, ux * sx + uz * sz),
    remaining = dLog(distance / ring.commitM),
    tan = Math.min(maxTan, remaining > 1e-6 ? Math.abs(delta) / remaining : maxTan),
    cos = 1 / Math.sqrt(1 + tan * tan),
    sin = tan * cos,
    turn = delta < 0 ? -1 : 1,
    dirX = -cos * ux - turn * sin * uz,
    dirZ = -cos * uz + turn * sin * ux;
  ringPoint.x = from.x + dirX * ring.lookAheadM;
  ringPoint.z = from.z + dirZ * ring.lookAheadM;
  return ringPoint;
}
