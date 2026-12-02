/** Owns this level's encounter admission and kiting input settings. */
import { ordinaryKiting, type KitingPolicy } from '../kitingPolicy';
export const kitingPolicy: KitingPolicy = { ...ordinaryKiting, pursuitRange: Infinity, patchInputs: true };
