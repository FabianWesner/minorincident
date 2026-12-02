/** Owns this level's encounter admission and kiting input settings. */
import { ordinaryKiting, type KitingPolicy } from '../kitingPolicy';
export const kitingPolicy: KitingPolicy = { ...ordinaryKiting, encounter: world => !world.systems.missions?.state.states['cure-released'] };
