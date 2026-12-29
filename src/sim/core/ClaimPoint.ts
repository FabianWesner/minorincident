/**
 * One synchronous claim point: the shared emitter asks whether a level-owned owner claimed the current observation, and
 * the owner answers during the synchronous event dispatch. `ask` drops a stale claim first, so a claim only ever covers
 * the observation it was made in; `undefined` means no owner claimed it (`true` for a plain veto/claim slot).
 *
 * This is the one primitive for the former hand-rolled emit-then-read-back slots (`Set<id>`, single-id scalars, boolean
 * flags and supplied values). The architecture guard discovers veto events through `ask` and rejects hand-rolled slots.
 */
export class ClaimPoint<K, V = true> {
  private readonly claims = new Map<K, V>();
  /** Claim the current observation for `key`, optionally publishing a value the emitter reads back. */
  claim(key: K, value: V = true as V): void {
    this.claims.set(key, value);
  }
  /** Drop a stale claim, run the observation, and consume `key`'s claim (undefined = the owner did not claim it). */
  ask(key: K, observe: () => void, hasListener: () => boolean = () => true): V | undefined {
    this.claims.delete(key);
    if (!hasListener()) return undefined;
    observe();
    const value = this.claims.get(key);
    this.claims.delete(key);
    return value;
  }
}
