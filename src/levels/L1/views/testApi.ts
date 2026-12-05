/** Owns the level's browser test fixtures while preserving the public test API names and production paths. */
import type { Game } from '../../../game/Game';
import { installGroveOutbreak } from '../../../sim/root/installGroveOutbreak';
export function testApi(game: Game) {
  return {
    outbreak: (setup?: import('../../../sim/root/installGroveOutbreak').GroveOutbreakSetup) => {
      installGroveOutbreak(game.world, setup);
      return { civilians: game.world.systems.npcs!.civilians.outbreak!.liveCivilians() };
    },
    stats: () => ({
      ...game.world.systems.npcs?.civilians.outbreak?.stats,
      live: game.world.systems.npcs?.civilians.outbreak?.liveCivilians() ?? 0,
    }),
  };
}
import { runAudioL1Bot } from './audioBot';
export const audioApi = (_game: Game) => ({ runBot: () => runAudioL1Bot(_game) });
