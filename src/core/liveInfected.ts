/**
 * The one "live, visible infected" predicate: alive, drawn, not hidden by its brain (inside a building, under a
 * vent), and not still rising from a bite. Variants are explicit options instead of hand-typed copies.
 */
export interface InfectedLike {
  health: { current: number };
  hidden?: boolean;
  infected?: { hidden?: boolean } | null;
  infectionRise?: unknown;
  emerging?: unknown;
}

export interface LiveInfectedOptions<T extends InfectedLike> {
  /** Also reject a body still climbing out of a door or hatch. */
  notEmerging?: boolean;
  /** A downed body still counts while this returns true (e.g. an ally may finish it). */
  downed?: (e: T) => boolean;
}

export function isLiveInfected<T extends InfectedLike>(e: T, options?: LiveInfectedOptions<T>): boolean {
  return (
    (e.health.current > 0 || !!options?.downed?.(e)) &&
    !e.hidden &&
    !e.infected?.hidden &&
    !e.infectionRise &&
    !(options?.notEmerging && e.emerging)
  );
}
