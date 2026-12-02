/** Owns this level's encounter admission and kiting input settings. */
import { ordinaryKiting, type KitingPolicy } from '../kitingPolicy';
export const kitingPolicy: KitingPolicy = {
  ...ordinaryKiting,
  includes: (world, entity, targetsCourier) => world.systems.missions?.state.l3?.phase !== 'attack' || targetsCourier(entity),
};
