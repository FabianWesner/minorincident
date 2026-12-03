/** Owns this level's encounter admission and kiting input settings. */
import { ordinaryKiting, type KitingPolicy } from '../kitingPolicy';
export const kitingPolicy: KitingPolicy = {
  ...ordinaryKiting,
  pursuitRange: 6,
  encounter: world => ['emerged', 'search'].includes(world.systems.missions?.state.l5?.phase ?? ''),
};
