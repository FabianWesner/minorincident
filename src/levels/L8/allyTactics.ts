/** Guards waiting outside an arena leave its active fight to the courier. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { inRect, l8Route } from './data/bosses';
import { l8Of } from './access';
export const arenaFireBoundary: AllyCombatStrategy = {
  canFireAt(world, at) {
    const arena = l8Of(world.systems.missions)?.state.arenas.find(v => v.phase === 1 || v.phase === 2);
    const zone = arena && l8Route.find(v => v.id === arena.id)?.zone;
    return !zone || !inRect(at, zone);
  },
};
