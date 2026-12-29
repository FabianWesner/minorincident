/**
 * Fair target choice with commitment (PO 2026-12-16: "They should actually make not much difference between the player
 * and the other non-zombies. Everybody's equally good. ... after they started attacking or looking at someone, they
 * should stay and not randomly switch right away."). Shared by both infected brains in every level:
 * - every living human the body notices competes on distance (the courier only with the level's courier priority, which
 *   the level rules keep small), using the archetype's own player sight for the courier;
 * - a chosen target is kept for at least `minLockS`, and afterwards only a candidate at least `switchM` nearer takes over;
 *   a lost, dead or hidden target ends the lock at once (the brains' existing loss handling).
 * Archetype bodies before this rule only ever chased the courier once they saw her (hearing was the only way to a
 * civilian), so heavies and specials walked past the people next to them.
 */
import { infectedTraits } from '../../../data/infected';
import { onBeat } from '../../../core/agent';
import { dHypot } from '../../../core/deterministicMath';
import { keyed } from '../../world/AgentKeys';
import { Status } from '../../status/Status';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { lockHeld, targetChoice } from './targetLock';
import { alert, alerted, seesPlayer, type AwarenessContext } from './awareness';

/** The courier's distance offset in target choice (level rules; the director's pressure bias otherwise). */
export function courierPriority(sys: Pick<AwarenessContext, 'world' | 'humanPerception'>): number {
  return sys.world.rules.perception.courierPriorityM ?? sys.humanPerception?.playerBiasM ?? 0;
}

/**
 * Archetype brain (heavies, specials, animals; Alphas keep their own acquisition): on its beat, an idle, wandering or
 * chasing body compares the courier (when its archetype sight sees her, or she is the chased target) with every other
 * living human it notices, and commits to the nearest with the shared lock rule. Authored orders, pressure, lures,
 * special moves, grabs and level-held targeting keep their target.
 */
export function archetypeRetarget(sys: AwarenessContext, e: EntitySnapshot, b: InfectedState): void {
  const world = sys.world,
    tick = world.tick,
    perception = sys.humanPerception;
  const engaged = b.state === 'chase' || b.state === 'attack' || b.state === 'alerted';
  const held = b.heardTargetId || (engaged ? 1 : 0);
  // Every writer of the target (sight, hearing, provocation, orders) starts a lock; observed here, once per tick.
  if (held !== (b.lockedTargetId ?? 0)) {
    b.lockedTargetId = held;
    b.targetLockedAt = tick;
  }
  if (!perception || world.debug.inspectionGhost || !onBeat(keyed(e), tick, targetChoice.cadenceTicks)) return;
  if (b.state !== 'idle' && b.state !== 'wander' && b.state !== 'chase') return;
  // Alphas keep their own acquisition and the territory leash (reactions.ts); authored territories are Alpha-only.
  if (
    infectedTraits(e.archetype)?.alpha ||
    b.specialAttack ||
    b.grabUntil > tick ||
    b.scripted ||
    b.investigate ||
    e.emerging ||
    (e.noiseTarget && tick < e.noiseTarget.until) ||
    (b.pressureTarget && tick < b.pressureTarget.until) ||
    (b.provoked && tick < b.provoked.until) ||
    Status.stunned(e, tick) ||
    world.systems.infected!.holdsTargeting(e.id, 'notice')
  )
    return;
  const hunting = b.state === 'chase';
  const current = b.heardTargetId || (hunting ? 1 : 0);
  if (hunting && lockHeld(tick, b.targetLockedAt)) return;
  const player = world.entities.get(1);
  let best = 0,
    bestDistance = Infinity,
    currentDistance = Infinity;
  for (const h of perception.humans.within(e.transform, perception.rangeM)) {
    const isCurrent = h.id === current;
    if (h.id === 1) {
      if (!player || !(isCurrent || seesPlayer(sys, e, player))) continue;
    } else if (!(isCurrent ? perception.tracks(e, h.position, h.id) : perception.notices(e, h.position, h.id))) continue;
    const entity = world.entities.get(h.id),
      d =
        dHypot(h.position.x - e.transform.x, h.position.z - e.transform.z) +
        (h.id === 1 ? courierPriority(sys) : 0) +
        (entity ? (world.hooks.infected?.targetBias?.(world, e, entity, h.id === 1) ?? 0) : 0);
    if (isCurrent) currentDistance = d;
    if (d < bestDistance) {
      best = h.id;
      bestDistance = d;
    }
  }
  if (!best || best === current) return;
  // The courier from calm stays with the existing archetype sight path (idleOrWander), unchanged.
  if (!hunting && best === 1) return;
  if (hunting && currentDistance - bestDistance < targetChoice.switchM) return;
  b.heardTargetId = best === 1 ? 0 : best;
  b.lockedTargetId = best;
  b.targetLockedAt = tick;
  if (!hunting) {
    alert(sys, e);
    alerted(sys, e, best, perception.sees(e, perception.humans.get(best)!.position) ? 'sight' : 'hearing');
  }
}
