// The heroine behind ?film as present in the picture as the one she replaces: she is as tall, but a third less of her is seen.
// Switched by `heroineSize` in src/render/characters/film/figureTable.ts; her approved file is only read.
import { heroineSize } from '../../src/render/characters/film/figureTable';
import type { Arms } from '../filmmotion/core/weapons';

/**
 * `broad`: how much broader below and above the neck than the height asks for. `weapons`: as large as the game draws them for her; nail gun,
 * rifle, shotgun and hunting rifle a little smaller, the largest at which both hands stay on them (tools/filmmotion/armed.ts).
 */
const game = {
  file: 'heroine-game',
  times: 1.1,
  broad: { by: 1.12, head: 1.18, neck: [1.05, 1.12] as [number, number] },
  weapons: { pistol: 1, crowbar: 1, baton: 1, 'nail-gun': 0.7, rifle: 0.88, smg: 0.7, shotgun: 0.8, 'hunting-rifle': 0.74, molotov: 1, grenade: 1, flashbang: 1 } satisfies Arms,
};
/** Nothing: her own file in its own size. */
export const her = (heroineSize as string) === 'game' ? game : undefined;
