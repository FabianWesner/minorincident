/** No friendly fire: the sources whose bullets must never damage the courier (Damage.routeHit). */
import type { EntitySnapshot } from '../world/types';

/** A friendly source: the courier (melee, guns, explosives, fire), player-attributed hazards/chains, allied fighters
 * (soldiers, officers, firefighters, armed civilians and survivors) and scripted allied set pieces (the tank and
 * helicopter). Infected never are. */
export function friendlyCapable(source: EntitySnapshot | undefined | null): boolean {
  return (
    !!source &&
    !source.infected &&
    !source.infection &&
    (source.id === 1 || !!source.playerDamageSource || !!source.civilian?.ally || source.kind === 'setpiece')
  );
}
