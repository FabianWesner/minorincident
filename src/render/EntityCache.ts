/**
 * EntityCache owns the lifetime rule for view state keyed by entity id. Entity ids are reused after an in-place
 * checkpoint restore (EntityStore.restore resets the id counter), so every per-id cache in render/ui goes through this
 * helper: it clears itself when the store's `restoreEpoch` changes (read through an EpochClock), and an optional owner key (archetype, asset id, …)
 * makes a lookup miss when the id now belongs to a different owner. `onDrop` releases whatever an invalidated value holds
 * (scene nodes, materials); it runs for invalidation (epoch change, owner miss, a `set` over a value held for another
 * owner), never for the caller's own `delete`/`clear` or a `set` for the same owner. Every member first applies a
 * pending epoch change. Call sites read like a `Map<number, V>`.
 */
/** Reads the current restore epoch (normally `() => world.entities.restoreEpoch`). Read lazily, so a field
 * initializer can build a cache before the owning view's constructor has assigned its world. */
export type EpochClock = () => number;

export class EntityCache<V> implements Iterable<[number, V]> {
  private readonly items = new Map<number, V>();
  private readonly owners = new Map<number, unknown>();
  private epoch: number | undefined;

  constructor(
    private readonly clock: EpochClock,
    private readonly onDrop?: (value: V, id: number) => void,
    /** Whether a value still fits whoever has this id after a restore. What fits stays, so that it is in the first picture
     * after a death: a large model that is built anew is missing until it is loaded and compiled. */
    private readonly fits?: (value: V, id: number, owner: unknown) => boolean,
  ) {}

  /** The value for `id`; undefined when absent or held for another owner (the stale value is dropped). */
  get(id: number, owner?: unknown): V | undefined {
    return this.valid(id, owner) ? this.items.get(id) : undefined;
  }
  has(id: number, owner?: unknown): boolean {
    return this.valid(id, owner) && this.items.has(id);
  }
  set(id: number, value: V, owner?: unknown): this {
    this.sync();
    const previous = this.items.get(id);
    if (this.onDrop && previous !== undefined && previous !== value && this.owners.get(id) !== owner) this.onDrop(previous, id);
    this.items.set(id, value);
    if (owner === undefined) this.owners.delete(id);
    else this.owners.set(id, owner);
    return this;
  }
  delete(id: number): boolean {
    this.sync();
    return this.forget(id);
  }
  clear(): void {
    this.sync();
    this.items.clear();
    this.owners.clear();
  }
  get size(): number {
    this.sync();
    return this.items.size;
  }
  keys(): MapIterator<number> {
    this.sync();
    return this.items.keys();
  }
  values(): MapIterator<V> {
    this.sync();
    return this.items.values();
  }
  entries(): MapIterator<[number, V]> {
    this.sync();
    return this.items.entries();
  }
  [Symbol.iterator](): MapIterator<[number, V]> {
    return this.entries();
  }
  forEach(callback: (value: V, id: number) => void): void {
    this.sync();
    this.items.forEach(callback);
  }
  /** False (and the value is dropped) when `owner` is given and differs from the stored owner. */
  private valid(id: number, owner: unknown): boolean {
    this.sync();
    if (owner === undefined || !this.items.has(id) || this.owners.get(id) === owner) return true;
    const value = this.items.get(id) as V;
    this.forget(id);
    this.onDrop?.(value, id);
    return false;
  }
  private forget(id: number): boolean {
    this.owners.delete(id);
    return this.items.delete(id);
  }
  private sync(): void {
    const now = this.clock();
    if (this.epoch === now) return;
    const first = this.epoch === undefined;
    this.epoch = now;
    if (first) return;
    const dropped = [...this.items].filter(([id, value]) => !this.fits?.(value, id, this.owners.get(id)));
    for (const [id] of dropped) this.forget(id);
    if (this.onDrop) for (const [id, value] of dropped) this.onDrop(value, id);
  }
}

/** A source whose epoch never changes: standalone tools and tests that never restore a checkpoint. */
export const fixedEpoch: EpochClock = () => 0;
