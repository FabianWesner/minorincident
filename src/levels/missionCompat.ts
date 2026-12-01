/**
 * Compatibility accessors for readers of the old per-level fields (`missions.l8`, `world.l7Encounters`, ...). Each
 * level's compat.ts installs its own; they disappear when their last reader moves to a hook or presentation query.
 */
import { Mission } from '../sim/missions/Mission';
import type { LevelId } from '../sim/missions/level';

/** `mission[name]` returns the wrapped controller class of level `id`, or null when another level (or none) is loaded. */
export function defineMissionCompat(name: string, id: LevelId): void {
  Object.defineProperty(Mission.prototype, name, {
    configurable: true,
    get(this: Mission) {
      const c = this.controller as { readonly id: LevelId; readonly level?: unknown } | null;
      return c?.id === id ? (c.level ?? null) : null;
    },
  });
}
