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
import { dHypot } from '../../../core/deterministicMath';
import { phaseOf, sideOf, type AgentIdentity } from '../../../core/agent';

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
