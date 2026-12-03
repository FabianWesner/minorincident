/** Owns the level's production visual inspection setup and authored camera pose. */
import type { Game } from '../../../../../src/game/Game';
export const visualCapture = {
  level: 'L2',
  items: ['vehicle-l2', 'benches-l2'],
  prepare: async (item: string) => {
    const a = window.__SS__!,
      game = (window.__SCENE__ as unknown as { game: Game }).game;
    a.teleport(1, item === 'vehicle-l2' ? { x: -70.5, z: 36.7 } : { x: -73.8, z: 42.7 });
    if (item === 'benches-l2') {
      // Include a child on the same authored seat path as the adults.
      const child = game.world.entities.get(game.world.systems.missions!.state.l2!.benchIds[0])!;
      child.civilian!.adult = false;
      child.civilian!.model = 'npc.civilian-kid';
      child.appearance!.asset = 'npc.civilian-kid';
      a.input.set({ move: { x: 0, z: -1 } });
      await a.step(360);
      a.input.set({ move: { x: 0, z: 0 } });
      a.teleport(1, { x: -71, z: 41 });
    }
    game.view.view.reset(game.world.entities.get(1)!.transform);
    await a.step(90);
    if (item === 'benches-l2') for (const id of game.world.systems.missions!.state.l2!.crewIds) game.world.entities.get(id)!.hidden = true;
  },
};
