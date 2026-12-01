/**
 * Per-system spawn ordinals for agents (infected, civilians, allies, companion, escorts, animals, vehicles). The
 * owning system calls `assign` at spawn (pool reuse gets a fresh key), so an agent's key depends only on how many
 * agents of its own system spawned before it, never on props, lights or other systems. Neutral scaffold (wave 3 K
 * P1): identities live in a side table outside the simulated state and nothing reads them yet; the F1 flip moves
 * them onto `EntitySnapshot.agent`, into snapshots and checkpoints, and switches the stagger and RNG sites listed in
 * docs/process/determinism-inventory.md.
 */
import type { AgentIdentity } from '../../core/agent';
import { seedOf } from '../../core/Rng';
import type { EntitySnapshot } from './types';

export const agentSystems = ['infected', 'civilian', 'ally', 'companion', 'escort', 'animal', 'vehicle'] as const;
export type AgentSystem = (typeof agentSystems)[number];
export type AgentOrdinals = Record<AgentSystem, number>;

const ordinalBits = 24;
const emptyOrdinals = (): AgentOrdinals => ({ infected: 0, civilian: 0, ally: 0, companion: 0, escort: 0, animal: 0, vehicle: 0 });

export class AgentKeys {
  private ordinals = emptyOrdinals();
  private readonly identities = new WeakMap<EntitySnapshot, AgentIdentity>();
  /** Next spawn ordinal of `system` (starts at 0). */
  next(system: AgentSystem): number {
    return this.ordinals[system]++;
  }
  /** Give `e` a fresh identity of `system`; replaces any identity the (pooled) record had before. */
  assign(e: EntitySnapshot, system: AgentSystem, seed: number): AgentIdentity {
    const n = this.next(system);
    const identity: AgentIdentity = {
      key: ((agentSystems.indexOf(system) << ordinalBits) | (n & ((1 << ordinalBits) - 1))) >>> 0,
      rng: seedOf(seed, `${system}:${n}`),
    };
    this.identities.set(e, identity);
    return identity;
  }
  /** Identity the owning system assigned to `e`, if any. */
  of(e: EntitySnapshot): AgentIdentity | undefined {
    return this.identities.get(e);
  }
  snapshot(): AgentOrdinals {
    return { ...this.ordinals };
  }
  restore(s: AgentOrdinals): void {
    this.ordinals = { ...emptyOrdinals(), ...s };
  }
  reset(): void {
    this.ordinals = emptyOrdinals();
  }
}
