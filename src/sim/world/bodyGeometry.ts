/**
 * Physical actor radii, solid corpses and the courier's soft-contact group. Solid admission and crowd spacing share
 * these component-based queries; authored moving envelopes remain separate numeric clearance geometry.
 */
import { survivor } from '../../data/survivor';
import { infectedTraits } from '../../data/infected';
import type { EntitySnapshot } from './types';

/** One physical footprint. Reach, crowd spacing and animation envelopes are owned by combat/presentation. */
export function actorRadius(e: EntitySnapshot): number {
  // Corgi uses a 0.88 m wide capsule, with fore/aft probes for its longer body.
  if (e.health.current <= 0 && e.infected?.variant?.includes('mega-alpha')) return 1.45;
  if (e.health.current <= 0 && infectedTraits(e.archetype)?.alpha) return 1;
  return e.companion ? 0.44 : e.survivor ? survivor.radius : (e.combat?.radius ?? 0.35);
}
export function solidLargeCorpse(e: EntitySnapshot): boolean {
  // The flock's dead birds are small; a pile of them must never wall the courier in (the flights leave 20+ corpses). The zoo flamingo (civilian) stays solid like before.
  if (infectedTraits(e.archetype)?.smallCorpse) return false;
  // Corpses on a high platform must not block its narrow stairs.
  if (e.infected?.megaPhase && e.transform.y > 2) return false;
  return (
    e.health.current <= 0 &&
    (!!e.civilian?.enclosureAnimal || !!infectedTraits(e.archetype)?.solidCorpse || !!e.infected?.variant?.includes('mega-alpha'))
  );
}
/** Living members of the courier's group are soft contact for her capsule.
 * Character separation still gives the follower room; physical admission and
 * the final transaction must not turn a packed group into a movement wall. */
export function courierFollower(e: EntitySnapshot): boolean {
  return (
    e.health.current > 0 &&
    !e.hidden &&
    !e.infected &&
    !e.infection &&
    !e.infectionRise &&
    (e.civilian?.survivor?.mode === 'follow' ||
      e.civilian?.ally?.follow?.targetId === 1 ||
      (e.civilian?.ally?.role === 'firefighter' && !e.civilian.ally.hold) ||
      (e.escort && e.escort.state !== 'dead') ||
      !!e.companion)
  );
}
