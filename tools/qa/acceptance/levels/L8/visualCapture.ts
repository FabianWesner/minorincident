/** Owns the level's production visual inspection setup and authored camera pose. */
import type { Game } from '../../../../../src/game/Game';
export const visualCapture = {
  level: 'L8',
  items: ['canopy-l8'],
  prepare: async () => {
    const a = window.__SS__!,
      game = (window.__SCENE__ as unknown as { game: Game }).game;
    a.teleport(1, { x: 105.9, z: -1 });
    game.view.view.reset(game.world.entities.get(1)!.transform);
    await a.step(2);
  },
};
