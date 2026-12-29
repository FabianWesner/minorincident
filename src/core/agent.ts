/**
 * Agent identity: a stable per-system spawn key plus a serializable per-entity RNG state. Everything that today
 * derives timing, sides or personal offsets from the entity id (`id % N`, `id & 1`, `id * 2.399963`, `personal(id, …)`)
 * moves onto these helpers in the determinism flip (wave 3 K, F1), so adding an unrelated entity no longer re-phases
 * the crowd. The site list lives in docs/process/determinism-inventory.md. Pure functions, no simulation state here.
 */

export interface AgentIdentity {
  /** Per-system spawn ordinal in the low 24 bits, the system index above it (unique across systems). */
  readonly key: number;
  /** mulberry32 state for `draw()` (src/core/Rng.ts). */
  rng: number;
  /** Crowd look ordinal (hair, skin, trousers, shirt); a turned person keeps the look it had alive. */
  readonly look: number;
}

/** 32-bit integer avalanche (lowbias32); spreads consecutive keys over the whole range. */
export function mix32(value: number): number {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Stable tick phase in [0, period). */
export function phaseOf(a: AgentIdentity, period: number): number {
  return mix32(a.key) % period;
}

/** True on this agent's beat: replaces `(tick + e.id) % period === offset`. */
export function onBeat(a: AgentIdentity, tick: number, period: number, offset = 0): boolean {
  return (tick + phaseOf(a, period)) % period === offset;
}

/** Stable left/right choice: replaces `e.id % 2 ? 1 : -1` and `e.id & 1`. */
export function sideOf(a: AgentIdentity): 1 | -1 {
  return mix32(a.key ^ 0x5bd1e995) & 1 ? 1 : -1;
}

/** Stable value in [0, 1) per (agent, salt): `groupNature.personal(id, salt)` keyed by the agent instead of the id. */
export function personal(a: AgentIdentity, salt: number): number {
  return personalHash(a.key, salt);
}

/** The groupNature hash over any integer key (groupNature.personal moves here in the follower flip). */
export function personalHash(key: number, salt: number): number {
  let h = Math.imul(key ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Golden-angle spread by spawn ordinal: replaces `e.id * 2.399963`. */
export function goldenAngle(a: AgentIdentity): number {
  return (a.key & 0xffffff) * 2.399963;
}
