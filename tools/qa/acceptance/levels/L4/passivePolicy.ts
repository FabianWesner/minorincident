/** Owns the stationary hold and combat admission of this level's passive audit. */
import { ordinaryPassive, type PassivePolicy } from '../passivePolicy';
export const passivePolicy: PassivePolicy = { ...ordinaryPassive, hold: world => world.systems.missions?.state.l4?.phase === 'war' };
