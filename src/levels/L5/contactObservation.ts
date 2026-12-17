import { dHypot } from '../../core/deterministicMath';
import { FIXED_DT } from '../../core/Clock';
import { actorRadius, courierFollower } from '../../sim/world/SolidRegistry';
import type { NavGrid } from '../../sim/nav/NavGrid';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';

export function observeContact(
  world: SimWorld,
  e: EntitySnapshot,
  distance: number,
  isForced: boolean,
  rejectedCompanions: Map<EntitySnapshot, EntitySnapshot>,
): void {
  const response = e.locomotion,
    blocker = world.solids.blockingBody(e.id);
  // Either half of the pair can be rejected: a stationary corgi can also
  // seal a follower's route. Let just the companion yield to break symmetry
  // (storefront: a dog standing on a follower's only waypoint locked both for good).
  if (response?.updatedAt === world.tick && distance / FIXED_DT <= 1.2 && !isForced) {
    // The dog's wider spacing ring can hold a follower too, without a
    // rejected commit: count a stalled follower inside that ring as held.
    const spacing = !blocker?.companion && yieldsTo(e) ? heldBySpacing(world, e) : undefined;
    const companion = e.companion && blocker && yieldsTo(blocker) ? e : yieldsTo(e) && blocker?.companion ? blocker : spacing;
    if (companion) rejectedCompanions.set(companion, e.companion ? blocker! : e);
  }
}

/** A companion whose spacing ring (0.9 m outside the Metro queue) touches this stalled body. */
function heldBySpacing(world: SimWorld, e: EntitySnapshot): EntitySnapshot | undefined {
  for (const o of world.entities.iterate())
    if (
      o.companion &&
      o.companion.state !== 'hide' &&
      !o.hidden &&
      o.health.current > 0 &&
      dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) < 0.9 + actorRadius(e) + 0.1
    )
      return o;
  return undefined;
}

/** Apply the observed contacts after motion publishing. */
export function finishContacts(world: SimWorld, rejectedCompanions: Map<EntitySnapshot, EntitySnapshot>): void {
  // The courier can be held by the dog's body as well while she presses on.
  const courier = world.entities.get(1),
    held = courier && world.solids.blockingBody(1);
  if (
    courier &&
    held?.companion &&
    (world.inputFrame.move.x || world.inputFrame.move.z) &&
    world.previousPlayer &&
    dHypot(courier.transform.x - world.previousPlayer.x, courier.transform.z - world.previousPlayer.z) / FIXED_DT <= 1.2
  )
    rejectedCompanions.set(held, courier);
  for (const e of world.entities.iterate())
    if (e.companion) {
      const c = e.companion;
      // A passer that stopped inside the dog (its slot is there while the courier waits) keeps its pass until it is clear:
      // ending the pass with the body still inside failed the collision invariant (L5 metro stairs, skilled seed 9).
      if (c.letPass && world.tick >= c.letPass.until) {
        const passer = world.entities.get(c.letPass.id);
        if (passer && passer.health.current > 0 && insideLongBody(e, passer)) c.letPass.until = world.tick + 1;
        else delete c.letPass;
      }
      // Projection can alternate tiny accepted and rejected steps. Reset on
      // real progress or a contact gap, rather than losing the stall on jitter.
      if (
        c.contactFrom &&
        (dHypot(e.transform.x - c.contactFrom.x, e.transform.z - c.contactFrom.z) > 0.2 || world.tick - c.contactFrom.at > 30)
      ) {
        delete c.contactFrom;
        c.contactRejected = 0;
      }
      if (rejectedCompanions.has(e)) {
        c.contactFrom ??= { x: e.transform.x, z: e.transform.z, at: world.tick, blocker: rejectedCompanions.get(e)!.id };
        c.contactFrom.at = world.tick;
        c.contactFrom.blocker = rejectedCompanions.get(e)!.id;
        c.contactRejected = (c.contactRejected ?? 0) + 1;
      }
    }
}

/** The companion's body has held a follower or the courier (AgentMotion counts it): pick a clear spot off that body's
 * route, or let it pass. */
export function contactGoal(world: SimWorld, e: EntitySnapshot, nav: NavGrid): { x: number; z: number } | undefined {
  const c = e.companion;
  if (!c || c.state === 'hide') return;
  if (
    c.contactYield &&
    (world.tick >= c.contactYield.until || dHypot(c.contactYield.x - e.transform.x, c.contactYield.z - e.transform.z) < 0.2)
  )
    delete c.contactYield;
  if (c.contactYield || (c.contactRejected ?? 0) < 30) return c.contactYield;
  const blocker = world.entities.get(c.contactFrom?.blocker ?? -1);
  if (!blocker || !yieldsTo(blocker)) return;
  // Step off the held body's route: perpendicular to where it is trying to go (its route, not just the line between the
  // two), at least 1 m.
  const v = blocker.id === 1 ? blocker.survivor?.velocity : blocker.locomotion && { x: blocker.locomotion.vx, z: blocker.locomotion.vz };
  const along =
    v && dHypot(v.x, v.z) > 0.2 ? { x: v.x, z: v.z } : { x: e.transform.x - blocker.transform.x, z: e.transform.z - blocker.transform.z };
  const length = dHypot(along.x, along.z) || 1,
    radius = actorRadius(e);
  search: for (const reach of [1.5, 1, 2])
    for (const sign of [-1, 1]) {
      const direction = { x: (-along.z / length) * sign, z: (along.x / length) * sign };
      const side = { x: e.transform.x + direction.x * reach, z: e.transform.z + direction.z * reach };
      if (
        !nav.visible(e.transform, side, radius) ||
        !world.solids.clear({ ...side, y: e.transform.y }, radius, e.id) ||
        world.solids.sweep(e, direction, reach) < reach - 0.01
      )
        continue;
      c.contactYield = { ...side, until: world.tick + 90 };
      break search;
    }
  // Wedged in a pocket with no clear spot: let the held body walk past the dog rather than lock both for good. A body
  // still walking through the dog keeps its pass until it is clear of the dog's long body (radii plus the 0.4 m half
  // spine): handing the pass to the next blocked follower left the first one inside the dog (L5 metro stairs).
  const passer = c.letPass && world.tick < c.letPass.until ? world.entities.get(c.letPass.id) : undefined;
  const passing = !!passer && passer.id !== blocker.id && insideLongBody(e, passer);
  if (!c.contactYield && !passing) c.letPass = { id: blocker.id, until: world.tick + 120 };
  return c.contactYield;
}

/** The other body is still within the dog's long body (both radii plus the 0.4 m half spine). */
function insideLongBody(dog: EntitySnapshot, other: EntitySnapshot): boolean {
  return dHypot(other.transform.x - dog.transform.x, other.transform.z - dog.transform.z) < actorRadius(dog) + actorRadius(other) + 0.4;
}

/** The companion yields after sustained rejection or while completing an existing yield. */
export function shouldYieldContact(e: EntitySnapshot): boolean {
  const c = e.companion;
  return !!c && ((c.contactRejected ?? 0) >= 30 || !!c.contactYield);
}

/** A follower column uses a shoulder position beside the courier. */
export function escortBesideM(world: SimWorld): number | undefined {
  // perf: store order is enough for `some` (values() sorted the whole store by id first).
  for (const f of world.entities.iterate()) if (f.civilian?.survivor?.mode === 'follow' && !f.hidden && f.health.current > 0) return 1.6;
  return undefined;
}

function yieldsTo(e: EntitySnapshot): boolean {
  return e.id === 1 || (!e.companion && courierFollower(e));
}
