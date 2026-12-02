/** The evacuation detail protects following evacuees from bites. */
import { protectEscorted } from '../../sim/outbreak/allyCombatStrategy';
import { l7EncountersOf } from './services';
export const evacuationRescue = protectEscorted(
  (world, id) => !!l7EncountersOf(world)?.state.roster.some(r => r.status === 'following' && r.id === id),
);
