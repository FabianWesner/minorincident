import type { GameStateSnapshot } from '../world/types';

/** Apply level-owned progression changes through one shared-system command. */
export function updateProgression(
  progression: NonNullable<GameStateSnapshot['progression']>,
  update: Partial<NonNullable<GameStateSnapshot['progression']>>,
): void {
  Object.assign(progression, update);
}
