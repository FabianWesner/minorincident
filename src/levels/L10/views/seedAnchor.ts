import type { Game } from '../../../game/Game';
import { l10PursuitOf } from '../services';
import { cure } from '../district';

export function resolveSeedAnchor(checkpoint?: string, anchor?: string): readonly [number, number] | undefined {
  return checkpoint ? cure.anchors[anchor ?? checkpoint] : undefined;
}

/** Page-side L10 seed controls preserve the seed script's load, teleport, step, then introduce order. */
export function seedAnchor(game: Game) {
  return {
    resolve: resolveSeedAnchor,
    introduce: (at: readonly [number, number]) => l10PursuitOf(game.world)!.introduce({ x: at[0] - 80, z: at[1] }),
  };
}
