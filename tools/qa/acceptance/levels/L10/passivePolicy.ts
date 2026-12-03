/** Owns the stationary hold and combat admission of this level's passive audit. */
import { ordinaryPassive, type PassivePolicy } from '../passivePolicy';
export const passivePolicy: PassivePolicy = {
  ...ordinaryPassive,
  combat: world => !world.systems.missions?.state.states['cure-installed'],
};
