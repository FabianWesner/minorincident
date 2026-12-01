/**
 * What the composition root (src/Game.ts) and the menus ask of a level around its load and play: the screen fade of a scripted
 * cut, a hand-over straight into the next level, a warm-up behind the loading card, a heavy load prepared during the previous
 * level, the next level's early asset warm-up, the touch interact button, and the assets to prefetch. Game.ts never names a
 * level; it reads these members of `LevelPackage.shell` / `LevelPackage.prefetch` (src/sim/missions/level.ts).
 */
import type { DistrictLayout, LevelComposition } from '../../content/districts/types';
import type { SimWorld } from '../world/SimWorld';

/** A full-screen fade the level asks for (presentation only). Durations in seconds; undefined = 0.2 s. */
export interface ScreenFade {
  /** The screen is black now. */
  readonly dark: boolean;
  /** Fade-out duration while it turns dark. */
  readonly outS?: number;
  /** Fade-in duration while it clears. */
  readonly inS?: number;
}

export interface LevelShell {
  /** The level's own screen fade this frame (a scripted cut); the shared strand rescue fade (TrapRescue) adds to it. */
  fade?(world: SimWorld): ScreenFade;
  /** True once when the level's ending hands over to the next level directly (no result screen); the level marks it consumed. */
  takeHandOver?(world: SimWorld): boolean;
  /** Warm-up run once per page behind the loading card (JIT warm-up of a cold set piece in a scratch world). */
  warmup?(composition: LevelComposition, layouts: readonly DistrictLayout[], seed: number, tier: 'high' | 'low'): Promise<void>;
  /** A heavy load: its district is assembled while the previous level loads, the old picture stays frozen during the load and
   *  the loading card repaints between the load stages. */
  readonly heavyLoad?: boolean;
  /** The next level's assets start warming before this level's finish (a long ride with spare bandwidth). */
  prefetchNextEarly?(world: SimWorld): boolean;
  /** The level offers the interact action outside the shared interactables (a vehicle repair): shows the touch button. */
  touchInteract?(world: SimWorld): boolean;
}

/** Assets the menus warm in the HTTP cache beyond the level's layout placements (src/assets/prefetch.ts). Plain data: it is
 *  posted to the prefetch worker. */
export interface LevelPrefetch {
  /** Authored dressing and extra assets, in request order. */
  readonly assets: readonly { readonly assetId: string; readonly decay?: string }[];
  /** Placement assets drawn in a fixed decay variant (asset id → decay). */
  readonly placementDecay?: Readonly<Record<string, string>>;
  /** Only these action view models are warmed; undefined = every integrated one. */
  readonly actions?: readonly string[];
}
