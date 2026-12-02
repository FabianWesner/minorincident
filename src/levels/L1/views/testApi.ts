/** Owns the level's browser test fixtures while preserving the public test API names and production paths. */
import type { Game } from '../../../Game';
import type { SSTestApi } from '../../../debug/testApi';
import { installGroveOutbreak } from '../../grove/outbreak';
export function testApi(game: Game): Pick<SSTestApi['npcs'], 'l1Outbreak' | 'l1Stats'> {
  return {
    l1Outbreak: setup => {
      installGroveOutbreak(game.world, setup);
      return { civilians: game.world.systems.npcs!.civilians.outbreak!.liveCivilians() };
    },
    l1Stats: () => ({
      ...game.world.systems.npcs?.civilians.outbreak?.stats,
      live: game.world.systems.npcs?.civilians.outbreak?.liveCivilians() ?? 0,
    }),
  };
}
import { runAudioL1Bot } from './audioBot';
export const audioApi = (game: Game) => ({ l1Bot: () => runAudioL1Bot(game) });
