// Adapted from folio-2025 by Bruno Simon (MIT).
import { cloneData } from './clone';
import type { Vec2 } from './maths';

/** Common event metadata, interpreted uniformly by logging, audio and presentation consumers. */
export interface EventIdentity<T extends string | number> { id: T }
export interface EventSource { sourceId: number }
export interface EventPosition { position: Vec2 }

export interface EventRecord<T extends string = string> {
  tick: number;
  type: T;
}
/** The tick pipeline lives in SimPhase.ts; re-exported for existing imports. */
export { SimPhase } from './SimPhase';

/** Ordered callback buckets, stable insertion order within each phase. */
export class EventBus<E extends EventRecord> {
  private readonly callbacks = new Map<string, Map<number, Set<(event: E) => void>>>();
  private readonly orders = new Map<string, number[]>();
  private readonly snapshots = new WeakMap<Set<(event: E) => void>, ((event: E) => void)[]>();
  private readonly log: E[] = [];
  private next = 0;
  private length = 0;
  /** Owners with a scalar-only event variant can copy it without serializing
   * it; other events still need independent nested payloads in the log. */
  constructor(private readonly copy: (event: E) => E = event => cloneData(event)) {}
  on(type: E['type'], callback: (event: E) => void, order = 1): () => void {
    let phases = this.callbacks.get(type);
    if (!phases) this.callbacks.set(type, (phases = new Map()));
    let bucket = phases.get(order);
    if (!bucket) {
      phases.set(order, (bucket = new Set()));
      this.orders.delete(type);
    }
    bucket.add(callback);
    this.snapshots.delete(bucket);
    return () => {
      bucket.delete(callback);
      this.snapshots.delete(bucket);
      if (!bucket.size) {
        phases.delete(order);
        this.orders.delete(type);
      }
      if (!phases.size) this.callbacks.delete(type);
    };
  }
  emit(event: E): void {
    this.log[this.next] = this.copy(event);
    this.next = (this.next + 1) % 10000;
    this.length = Math.min(10000, this.length + 1);
    this.dispatch(event);
  }
  /** Emit a synchronous claim observation, retaining it only when an owner subscribes. */
  observe(event: E): void {
    if (!this.hasListener(event.type)) return;
    this.log[this.next] = this.copy(event);
    this.next = (this.next + 1) % 10000;
    this.length = Math.min(10000, this.length + 1);
    this.dispatch(event);
  }
  private dispatch(event: E): void {
    const phases = this.callbacks.get(event.type);
    if (!phases) return;
    // Gameplay dispatches every fixed tick and crowd cue. Reuse the immutable
    // listener snapshots until registration changes; nested emits still see
    // fresh membership while the current phase keeps its original snapshot.
    let orders = this.orders.get(event.type);
    if (!orders) {
      orders = [...phases.keys()].sort((a, b) => a - b);
      this.orders.set(event.type, orders);
    }
    for (const order of orders) {
      const bucket = phases.get(order);
      if (!bucket) continue;
      let callbacks = this.snapshots.get(bucket);
      if (!callbacks) {
        callbacks = [...bucket];
        this.snapshots.set(bucket, callbacks);
      }
      for (const callback of callbacks) callback(event);
    }
  }
  hasListener(type: E['type']): boolean {
    return (this.callbacks.get(type)?.size ?? 0) > 0;
  }
  /** Returns events strictly after sinceTick; callers receive independent data. */
  events(sinceTick = -1): E[] {
    const output: E[] = [];
    for (let i = 0; i < this.length; i++) {
      const event = this.log[(this.next - this.length + i + 10000) % 10000];
      if (event.tick > sinceTick) output.push(structuredClone(event));
    }
    return output;
  }
  get listenerCount(): number {
    let count = 0;
    for (const phases of this.callbacks.values()) for (const bucket of phases.values()) count += bucket.size;
    return count;
  }
  reset(): void {
    this.callbacks.clear();
    this.orders.clear();
    this.log.length = 0;
    this.next = 0;
    this.length = 0;
  }
  init(): void {
    this.reset();
  }
  update(): void {}
  dispose(): void {
    this.reset();
  }
}
