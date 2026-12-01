import type { EntitySnapshot } from './types';
import { fnv1a } from '../../core/Rng';
import { AgentKeys } from './AgentKeys';

/** A small component map with stable numeric IDs, reset per scenario. */
export class EntityStore {
  private readonly entities = new Map<number, EntitySnapshot>();
  /** Membership changes invalidate lightweight actor query caches, including same-tick pool reuse. */
  revision = 0;
  /** Bumped whenever ids may be handed to different entities (checkpoint restore, reset). Views key their per-id
   * caches on it (render/EntityCache); it is not part of the simulated state. */
  restoreEpoch = 0;
  /** Stable per-system agent keys, assigned by the owning system at spawn (not simulated state yet; see AgentKeys). */
  readonly agentKeys = new AgentKeys();
  private nextId = 1;
  private nextAuxiliaryId = 1_000_000_000;
  create(entity: Omit<EntitySnapshot, 'id'>): EntitySnapshot {
    const record = { ...entity, id: this.nextId++ };
    this.entities.set(record.id, record);
    this.revision++;
    return record;
  }
  /** Keep incoming campaign identities free before the new level allocates its cast. */
  reserveIds(ids: readonly number[]): void {
    for (const id of ids) {
      if (id >= 1_000_000_000) this.nextAuxiliaryId = Math.max(this.nextAuxiliaryId, id + 1);
      else this.nextId = Math.max(this.nextId, id + 1);
    }
  }
  /** Begin a stable level-keyed actor sequence, retaining the shipped gameplay baseline. */
  /** Start the actor sequence `epoch` ids later (`actorSequenceEpoch` in SimWorld). */
  beginActorSequence(epoch: number): void {
    this.nextId += epoch;
  }
  /** Authored lighting/props must not shift actor IDs. A placement key also survives insertion/reordering of other props. */
  createAuxiliary(entity: Omit<EntitySnapshot, 'id'>, key?: string): EntitySnapshot {
    const id = key === undefined ? this.nextAuxiliaryId++ : 1_100_000_000 + (fnv1a(key) % 900_000_000);
    if (this.entities.has(id)) throw new Error(`Auxiliary entity ID collision: ${key ?? id}`);
    const record = { ...entity, id };
    this.entities.set(record.id, record);
    this.revision++;
    return record;
  }
  /** Adopt a prewarmed pooled record without creating a new entity object. */
  adopt(entity: EntitySnapshot): void {
    entity.id = this.nextId++;
    this.entities.set(entity.id, entity);
    this.revision++;
  }
  delete(id: number): void {
    if (this.entities.delete(id)) this.revision++;
  }
  replace(entity: EntitySnapshot): void {
    this.revision++;
    this.entities.set(entity.id, entity);
    if (entity.id >= 1_000_000_000) this.nextAuxiliaryId = Math.max(this.nextAuxiliaryId, entity.id + 1);
    else this.nextId = Math.max(this.nextId, entity.id + 1);
  }
  /** Checkpoint records keep numeric IDs stable for scripted actor references. */
  restore(records: EntitySnapshot[], player: EntitySnapshot): void {
    this.revision++;
    this.restoreEpoch++;
    this.entities.clear();
    this.nextId = 1;
    this.nextAuxiliaryId = 1_000_000_000;
    for (const entity of records) {
      this.entities.set(entity.id, entity.id === 1 ? player : entity);
      if (entity.id >= 1_000_000_000) this.nextAuxiliaryId = Math.max(this.nextAuxiliaryId, entity.id + 1);
      else this.nextId = Math.max(this.nextId, entity.id + 1);
    }
  }
  get(id: number): EntitySnapshot | undefined {
    return this.entities.get(id);
  }
  values(): EntitySnapshot[] {
    return [...this.entities.values()].sort((a, b) => a.id - b.id);
  }
  iterate(): IterableIterator<EntitySnapshot> {
    return this.entities.values();
  }
  remove(id: number): void {
    this.delete(id);
  }
  get size(): number {
    return this.entities.size;
  }
  init(): void {
    this.reset();
  }
  update(): void {}
  reset(): void {
    this.revision++;
    this.restoreEpoch++;
    this.entities.clear();
    this.nextId = 1;
    this.nextAuxiliaryId = 1_000_000_000;
    this.agentKeys.reset();
  }
  dispose(): void {
    this.reset();
  }
}
