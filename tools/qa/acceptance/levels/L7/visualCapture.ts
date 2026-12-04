/** Owns the level's production visual inspection setup and authored camera pose. */
export const visualCapture = {
  level: 'L7',
  items: ['bounds-l7'],
  prepare: async () => {
    const a = window.__SS__!,
      game = window.__SCENE__!.game;
    a.teleport(1, { x: 286.8, z: 15 });
    game.view.view.reset(game.world.entities.get(1)!.transform);
    await a.step(2);
  },
};
