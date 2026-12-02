/** Rescue fire protects evacuees crossing to the trucks. */
import { protectEscorted } from '../../sim/outbreak/allyCombatStrategy';
import { l9Of } from './access';
export const evacuationRescue = protectEscorted((world, id) => !!l9Of(world.systems.missions)?.driving.state.evacuating.includes(id));
