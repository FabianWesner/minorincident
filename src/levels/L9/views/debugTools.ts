/** Exposes the level's browser-only test fixtures alongside its view package. */
import type { Game } from '../../../game/Game';
import { l9Of } from '../access';
import { placeCar } from '../driving/course';

/** l9-train frame strips: park the mission APC at a pose (e.g. on a level crossing). */
function placeApc(game: Game, x: number, z: number, yaw = 0): void {
  const l9 = l9Of(game.world.systems.missions);
  const car = l9 && game.world.systems.vehicles?.cars.get(l9.state.carId);
  if (!l9 || !car) throw new Error('Load L9 and begin the drive before placing the APC');
  placeCar(l9.driving, car, x, z, yaw);
}
export const debugTools = { 'crossing-place-apc': placeApc };
declare module '../../../render/levelTools' {
  interface LevelBrowserTools {
    'crossing-place-apc': typeof placeApc;
  }
}
