/**
 * Concealing cover for archetype brains (PO 2026-12-17, L10 corn: "zombies lose track of me when I'm in the corn ... They
 * can still hear me when I shoot, but they cannot see me anymore. So they only follow me when they are very, very close").
 * The human brain already drops a hidden target through its tracking query (Perception.visibleTrack + coverBlocksSight);
 * archetype bodies (alphas, heavies, animals) kept a chase forever once it started. Here a chase on the courier ends after
 * `coverLossTicks` without sensing her while she stands in cover: the body walks to the spot where it last sensed her and
 * looks around there (`attracted`), then idles/wanders. Her sight within the level's concealed range, a run through the
 * stalks or a shot (senses.ts), or a hit (provocation) bring it back. Inert in levels without concealing areas.
 */
import { concealedAt } from '../../targeting/concealment';
import { ticks } from '../../../core/maths';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { alerted, partyMember, seesPlayer, type AwarenessContext } from './awareness';
import type { InfectedSystem } from './InfectedSystem';

export type CoverContext = AwarenessContext & Pick<InfectedSystem, 'hearing'>;
/** Grace before a chaser gives up (0.75 s): a blink between stalk rows does not end a chase. */
export const coverLossTicks = 45;
/** How long the body looks around the last-sensed spot before it goes back to idling (s). */
export const coverSearchS = 6;

/** Gunfire keeps her located this close for its one-second window, for every archetype (Alphas hear it this far anyway). */
const shotHeardM = 12;
function sensed(sys: CoverContext, e: EntitySnapshot, player: EntitySnapshot): boolean {
  const p = player.transform;
  return (
    seesPlayer(sys, e, player) ||
    sys.hearing.tracks(e, p, 1) ||
    (sys.hearing.shotActive(1) && (p.x - e.transform.x) ** 2 + (p.z - e.transform.z) ** 2 <= shotHeardM * shotHeardM)
  );
}

/** Archetype brains, before the state machine: lose a hidden courier, or find her again while searching for her. */
export function coverChase(sys: CoverContext, e: EntitySnapshot, b: InfectedState, player: EntitySnapshot): void {
  const tick = sys.world.tick,
    p = player.transform;
  if (b.coverSeen?.searching) {
    // A shot, a hit or the Alpha's own acquisition already ended the search.
    if (b.state !== 'attracted') delete b.coverSeen;
    else if (player.id === 1 && !player.hidden && sensed(sys, e, player)) {
      delete b.coverSeen;
      delete b.investigate;
      b.state = 'alerted';
      b.until = tick + 12;
      alerted(sys, e, 1, 'sight');
    }
    return;
  }
  // Only a chase on the courier while she stands in cover (never true in a level without concealing areas).
  if (
    player.id !== 1 ||
    b.state !== 'chase' ||
    (b.heardTargetId ?? 0) > 1 ||
    !concealedAt(sys.world, p.x, p.z) ||
    (b.provoked?.id === 1 && tick < b.provoked.until) ||
    sensed(sys, e, player)
  ) {
    delete b.coverSeen;
    return;
  }
  // The first unsensed tick marks where it lost her; the chase ends after the grace.
  if (!b.coverSeen) b.coverSeen = { x: p.x, z: p.z, tick };
  if (tick - b.coverSeen.tick < coverLossTicks || sys.world.systems.infected!.holdsTargeting(e.id, 'cover')) return;
  b.heardTargetId = 0;
  delete b.pressureTarget;
  b.grabUntil = 0;
  e.combat!.attacking = false;
  b.state = 'attracted';
  b.investigate = { x: b.coverSeen.x, z: b.coverSeen.z };
  b.until = tick + ticks(coverSearchS);
  b.coverSeen.searching = true;
  sys.world.events.emit({ type: 'ai.lostTarget', tick, sourceId: e.id, targetId: 1, cause: 'cover' });
}

/** A party noise (her shot) heard by a body searching for her in cover: it turns and runs at the sound again. True if handled. */
export function coverHeard(sys: AwarenessContext, e: EntitySnapshot, source: EntitySnapshot | undefined): boolean {
  const b = e.infected!;
  if (!b.coverSeen?.searching || b.state !== 'attracted' || !source || !partyMember(source)) return false;
  delete b.coverSeen;
  delete b.investigate;
  b.state = 'alerted';
  b.until = sys.world.tick + 6;
  return true;
}
