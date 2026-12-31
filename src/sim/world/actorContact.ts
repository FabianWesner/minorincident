import { alphaCorpseRadiusM } from '../../data/alphaLooks';
import type { SimWorld } from '../root/SimWorld';
/** Actor footprints and pairwise contact eligibility for the solid registry. */
import { infectedTraits } from '../../data/infected';
import { survivor } from '../../data/survivor';
import type { EntitySnapshot } from './types';
import type { Point } from './solidTypes';

/** One physical footprint. Reach, crowd spacing and animation envelopes are owned by combat/presentation. */
/** What a dead Alpha covers once it lies. */
export function alphaCorpseRadius(e: EntitySnapshot): number {
  return alphaCorpseRadiusM[e.infected?.variant ?? 'inf.alpha'] ?? 1;
}
export function actorRadius(e: EntitySnapshot): number {
  // Corgi uses a 0.88 m wide capsule, with fore/aft probes for its longer body.
  if (e.health.current <= 0 && infectedTraits(e.archetype)?.alpha) {
    // Dead since this tick (its own phase has not seen it yet): it still stands on its living footprint.
    if (e.infected && e.infected.state !== 'dead') return e.combat?.radius ?? 0.35;
    return e.infected?.fallingRadius ?? alphaCorpseRadius(e);
  }
  return e.companion ? 0.44 : e.survivor ? survivor.radius : (e.combat?.radius ?? 0.35);
}
export function solidLargeCorpse(e: EntitySnapshot, world?: SimWorld): boolean {
  // perf: only an authored lifecycle hook can make a living body solid; without one (and without its question, which a
  // hook may claim) a living body is never a solid corpse, so skip the trait lookups (same answer as the checks below).
  if (e.health.current > 0 && !(world?.systems.infected && world.hooks.lifecycle)) return false;
  // Flamingo corpses do not block the courier; other zoo animals retain their authored solidity.
  const traits = infectedTraits(e.archetype); // perf: one lookup (the lifecycle hook never changes an archetype)
  if (traits?.smallCorpse) return false;
  // Corpses on a high platform must not block its narrow stairs.
  const authored = world?.systems.infected?.prepareCorpseSolidity(e);
  if (authored !== undefined) return authored;
  // A solid settled over it (SolidRegistry): it lies under the solid until that leaves.
  if (e.underSolid) return false;
  return e.health.current <= 0 && (!!e.civilian?.enclosureAnimal || !!traits?.solidCorpse);
}
/**
 * A downed human who cannot rise: still lying after his down time while the population cap, the turn chain or the
 * outbreak's rise hold keeps him down (often for half a minute). He never walks away while he lies, so for steering, stall
 * detection and walk-out legs he is a solid body like a large corpse, and the infected route grids close the ground he
 * covers (`LyingBlockers`).
 */
export function lyingHuman(e: EntitySnapshot, tick: number): boolean {
  const c = e.civilian;
  return !!c && c.state === 'down' && tick >= c.until && !e.hidden && e.health.current > 0;
}
// A courage-hiding pet is invisible and follows without crowd contact; navigation still keeps it outside static walls.
export function actor(e: EntitySnapshot, world?: SimWorld): boolean {
  return (
    !!(e.survivor || e.infected || e.civilian || e.companion || e.escort) &&
    ((e.health.current > 0 && !e.corpse && e.civilian?.state !== 'finished') || solidLargeCorpse(e, world)) &&
    !e.hidden &&
    e.companion?.state !== 'hide' &&
    !e.infected?.hidden &&
    !e.pendingAdmission &&
    e.infected?.thrownBy === undefined &&
    e.passengerOf === undefined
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
/** The shared contact-permission consumer used by solid sweeps and crowd separation. A dog stepping aside for an infected
 * held behind it (companionInfectedYield) may walk past the courier: her spacing ring otherwise keeps it in a nook's mouth. */
export function companionPasses(a: EntitySnapshot, b: EntitySnapshot): boolean {
  return (
    a.companion?.letPass?.id === b.id ||
    b.companion?.letPass?.id === a.id ||
    (!!a.companion?.infectedYield && b.id === 1) ||
    (!!b.companion?.infectedYield && a.id === 1)
  );
}
/** Behind somebody in a doorway one waits this many ticks at most, then squeezes past (npc/walkOut.ts). */
export const doorPatience = 90;
/** On his way out through a door he steps over whoever lies in it, and squeezes past other people once he has waited long enough. */
function throughDoorway(a: EntitySnapshot, b: EntitySnapshot): boolean {
  const way = a.civilian?.walkOut;
  return !!way && !!b.civilian && !b.infected && (b.civilian.state === 'down' || (way.held ?? 0) >= doorPatience);
}
/** Passengers and clingers have an explicit owner. Cosmetics (dead bodies, debris) have no actor mask. */
export function pairExempt(a: EntitySnapshot | undefined, b: EntitySnapshot): boolean {
  if (!a) return false;
  if (a.contactExempt === b.id || b.contactExempt === a.id) return true;
  if (companionPasses(a, b)) return true;
  if (throughDoorway(a, b) || throughDoorway(b, a)) return true;
  if ((a.id === 1 && courierFollower(b)) || (b.id === 1 && courierFollower(a))) return true;
  const passenger = a.passengerOf,
    owner = a.attachedTo,
    other = b.attachedTo;
  return (
    (passenger !== undefined && passenger === b.passengerOf) ||
    (owner !== undefined && (owner === b.id || owner === other)) ||
    (other !== undefined && other === a.id)
  );
}
export function layers(a: Point, b: Point): boolean {
  return Math.abs(a.y - b.y) < 1.2;
}
export function exemption(e: EntitySnapshot): number | string | undefined {
  return (
    e.passengerOf ??
    e.attachedTo ??
    e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0]?.seatProp ??
    (courierFollower(e) ? 'courier-follower' : undefined)
  );
}
