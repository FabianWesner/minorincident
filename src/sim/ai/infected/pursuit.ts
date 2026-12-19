/**
 * Pursuit lines of the human brain: who runs where while a group chases a courier on the move.
 * Without this every chaser aims at her current position, so a group trails behind her in one file and arrives from one
 * side. Here each infected keeps one of three lines for life (its own identity decides, no shared state):
 *  - `tail`    runs at her (what all of them did before);
 *  - `cut`     runs at the point she will reach when it gets there (cuts the corner, arrives from ahead);
 *  - `flank`   as `cut`, and a few metres out to its own side (arrives from the side).
 * The offset shrinks to nothing close to her (`nearM`, `flankNearM`), so every line ends in the ordinary strike approach, and it is used only
 * while the aim point is clear ground in straight view (re-tested on the agent's beat); otherwise the body runs at her
 * as before. Speeds, reach and attack timing are untouched. Pure functions over plain state, deterministic maths.
 */
import { dHypot } from '../../../core/deterministicMath';
import { phaseOf, sideOf, type AgentIdentity } from '../../../core/agent';

export const pursuit = {
  /** The courier counts as on the move above this speed (m/s); below it the ring/hold rules apply. */
  movingMs: 2,
  /** A cut's lead fades in between `nearM` and `nearM + fadeM` from her; lines apply out to `farM`. */
  nearM: 3.5,
  fadeM: 3,
  farM: 22,
  /** Longest look-ahead (s) and lead distance (m). */
  leadS: 1.1,
  maxLeadM: 5,
  /** Side offset of a flanker at full strength (m). It is held closer in than the lead (`flankNearM` + `flankFadeM`), so a
   * pack behind her runs as a wedge and its flankers come in beside her; at strike distance the aim is at her side. */
  flankM: 3,
  flankNearM: 1.8,
  flankFadeM: 2.5,
  /** The aim point's straight view is re-tested every this many ticks, on the agent's beat. */
  retestTicks: 10,
} as const;

export type PursuitLine = 'tail' | 'cut' | 'flank';

/** The line an infected keeps for life: two in five tail, two cut, one flanks. */
export function pursuitLine(agent: AgentIdentity): PursuitLine {
  const roll = phaseOf(agent, 5);
  return roll < 2 ? 'tail' : roll < 4 ? 'cut' : 'flank';
}

const aim = { x: 0, z: 0 };
/**
 * Where a chaser on `line` at `from` (run speed `runMs`) aims while the courier at `courier` moves with `velocity` (m/s).
 * Null when its line is the plain chase here (tail, a slow courier, too close, too far).
 * Returns a shared scratch point: read it before the next call.
 */
export function pursuitAim(
  agent: AgentIdentity,
  line: PursuitLine,
  from: { x: number; z: number },
  runMs: number,
  courier: { x: number; z: number },
  velocity: { x: number; z: number },
): { x: number; z: number } | null {
  if (line === 'tail') return null;
  const speed = dHypot(velocity.x, velocity.z);
  if (speed < pursuit.movingMs) return null;
  const distance = dHypot(courier.x - from.x, courier.z - from.z),
    flank = line === 'flank',
    near = flank ? pursuit.flankNearM : pursuit.nearM;
  if (distance <= near || distance > pursuit.farM) return null;
  const strength = Math.min(1, (distance - near) / (flank ? pursuit.flankFadeM : pursuit.fadeM));
  // Time to reach her at this body's pace, capped: a far chaser does not run at a point half a street ahead.
  const lead = Math.min(pursuit.maxLeadM, speed * Math.min(pursuit.leadS, distance / Math.max(1, runMs))) * strength;
  const hx = velocity.x / speed,
    hz = velocity.z / speed;
  const side = flank ? sideOf(agent) * pursuit.flankM * strength : 0;
  aim.x = courier.x + hx * lead - hz * side;
  aim.z = courier.z + hz * lead + hx * side;
  return aim;
}
