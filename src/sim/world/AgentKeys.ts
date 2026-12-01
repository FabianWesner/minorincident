/**
 * Per-system spawn ordinals for agents (infected, civilians, allies, companion, escorts, animals, vehicles). The
 * owning system calls `assign` at spawn (pool reuse gets a fresh key), so an agent's key depends only on how many
 * agents of its own system spawned before it, never on props, lights or other systems. The identity lives on
 * `EntitySnapshot.agent` (snapshots, checkpoints and the state hash carry it); the ordinals ride with the mission
 * checkpoint, so a retry hands out the same keys and per-entity RNG streams as the first attempt. Stagger, side and
 * RNG sites read the identity through `agentOf` (docs/process/determinism-inventory.md).
 */
import { mix32, type AgentIdentity } from '../../core/agent';
import { entityStream, seedOf, type RandomSource } from '../../core/Rng';
import type { EntitySnapshot } from './types';

export const agentSystems = ['infected', 'civilian', 'ally', 'companion', 'escort', 'animal', 'vehicle'] as const;
export type AgentSystem = (typeof agentSystems)[number];
export type AgentOrdinals = Record<AgentSystem, number>;

const ordinalBits = 24;
/** System index of identities derived from the entity id for records no owning system keyed (scripted props, tests). */
const unkeyedSystem = 0x7f;
const emptyOrdinals = (): AgentOrdinals => ({ infected: 0, civilian: 0, ally: 0, companion: 0, escort: 0, animal: 0, vehicle: 0 });

export class AgentKeys {
  private ordinals = emptyOrdinals();
  /** Next spawn ordinal of `system` (starts at 0). */
  next(system: AgentSystem): number {
    return this.ordinals[system]++;
  }
  /** The ordinal the next `assign(…, system, …)` hands out. */
  peek(system: AgentSystem): number {
    return this.ordinals[system];
  }
  /** Give `e` a fresh identity of `system`; replaces any identity the (pooled) record had before. A conversion
   * (`keepLook`) keeps the look of the person it was. */
  assign(e: EntitySnapshot, system: AgentSystem, seed: number, keepLook = false): AgentIdentity {
    const n = this.next(system),
      key = ((agentSystems.indexOf(system) << ordinalBits) | (n & ((1 << ordinalBits) - 1))) >>> 0;
    const identity: AgentIdentity = {
      key,
      rng: seedOf(seed, `${system}:${n}`),
      look: keepLook && e.agent ? e.agent.look : mix32(key ^ seed) >>> 8,
    };
    e.agent = identity;
    return identity;
  }
  /** Identity the owning system assigned to `e`, if any. */
  of(e: EntitySnapshot): AgentIdentity | undefined {
    return e.agent;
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

/** The agent's identity; a record no owning system keyed gets one derived from its id (stored, so draws advance). */
export function agentOf(e: EntitySnapshot): AgentIdentity {
  return (e.agent ??= { key: ((unkeyedSystem << ordinalBits) | (e.id & 0xffffff)) >>> 0, rng: mix32(e.id ^ 0x2545f491), look: e.id });
}

/** Stable look ordinal for crowd colours (hair, skin, trousers, shirt): survives a turn and unrelated spawns. */
export function lookOf(e: EntitySnapshot): number {
  return e.agent?.look ?? e.id;
}

/** The agent's own random stream as a `RandomSource` (for code written against `Rng`, e.g. `planSearch`). */
export function agentRng(e: EntitySnapshot): RandomSource {
  return entityStream(agentOf(e));
}
