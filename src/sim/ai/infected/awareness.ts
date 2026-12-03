import { concealedAt, coverBlocksSight } from '../../targeting/concealment';
/**
 * Awareness: what an infected knows and announces. Archetype sight (`seesPlayer`), the human brain's look-around
 * (`perceive`, `sight`, herd cues) and the search it starts on losing a target, provocation memory, alert state and
 * events, who counts as the courier's party, and whether the courier stands still. The vision/hearing model itself is
 * ../Perception.ts; the reactions to hits, noise and orders are in reactions.ts.
 * Context (`AwarenessContext`): hooks, humanPerception, infectedNav, rules, world.
 */
import { agentRng } from '../../world/AgentKeys';
import { campaignTuning } from '../../../data/campaignTuning';
import type { HumanTarget } from '../../outbreak/types';
import { planSearch, type HumanBrain } from '../Search';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { hearingReactionTicks } from './constants';
import { ticks } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dCos, dSin, dAtan2 } from '../../../core/deterministicMath';

export type AwarenessContext = Pick<InfectedSystem, 'hooks' | 'humanPerception' | 'infectedNav' | 'rules' | 'world'>;

// Herd-cue scratch (written before each read; no allocation in the hot path).
const cueQuery = { x: 0, z: 0, r: 2 };
const cueNeighbors: number[] = [];

export function provokerOf(sys: AwarenessContext, b: InfectedState): EntitySnapshot | undefined {
  const p = b.provoked;
  if (!p) return undefined;
  const source = sys.world.entities.get(p.id);
  if (sys.world.tick >= p.until || !source || source.health.current <= 0 || source.hidden) {
    delete b.provoked;
    return undefined;
  }
  return source;
}
export function alert(sys: AwarenessContext, entity: EntitySnapshot): void {
  if (entity.infected!.state === 'idle' || entity.infected!.state === 'wander') {
    entity.infected!.state = 'alerted';
    entity.infected!.until = sys.world.tick + 6;
  }
}
export function alerted(sys: AwarenessContext, e: EntitySnapshot, sourceId: number, cause: 'hearing' | 'sight' | 'noise'): void {
  sys.world.events.emit({ type: 'ai.alerted', tick: sys.world.tick, sourceId, targetId: e.id, cause, position: { ...e.transform } });
}
export function partyMember(e: EntitySnapshot): boolean {
  return (
    e.id === 1 ||
    !!e.companion ||
    (!!e.escort && !e.escort.child && !['dead', 'downed'].includes(e.escort.state)) ||
    e.civilian?.survivor?.mode === 'follow' ||
    e.civilian?.ally?.follow?.targetId === 1
  );
}

/** Existing archetype vision: 110 degrees / 14 m, weather, light and smoke unchanged. */
export function seesPlayer(sys: AwarenessContext, e: EntitySnapshot, player: EntitySnapshot): boolean {
  const dx = player.transform.x - e.transform.x,
    dz = player.transform.z - e.transform.z,
    distance = dHypot(dx, dz);
  const range =
    14 * (sys.world.systems.weather?.modifiers.infectedSight ?? 1) * (sys.world.systems.lightPower?.sightMultiplier(player.transform) ?? 1);
  const concealedM = sys.world.rules.perception.concealedSightM ?? undefined;
  const concealed = (p: { x: number; z: number }) => concealedAt(sys.world, p.x, p.z);
  return (
    distance <=
      (concealedM === undefined ? range : Math.min(range, concealed(e.transform) || concealed(player.transform) ? concealedM : 14)) &&
    !(concealedM !== undefined && coverBlocksSight(sys.world, [e.transform.x, e.transform.z], [player.transform.x, player.transform.z])) &&
    (distance === 0 || (dx * dCos(e.transform.yaw) - dz * dSin(e.transform.yaw)) / distance >= dCos((55 * Math.PI) / 180)) &&
    sys.world.systems.combat!.query.visible(e.transform, player.transform) &&
    !sys.world.systems.combat!.effects.smokeBlocks(e.transform, player.transform)
  );
}
/** Re-evaluates the closest visible human (0.25 s cadence); losing every human while chasing starts a search. */
export function perceive(sys: AwarenessContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  // Metro arrivals must enter the defence before selecting seated bystanders.
  // The courier and following party can still interrupt via noticeDuringApproach.
  const hold = sys.rules.arrivalHold,
    order = sys.world.systems.infected!.authoredOrder(e.id),
    holdsFocus = !!order?.holdsFocus && (!b.scripted || brain.focusId === order.targetId);
  if (
    brain.mode === 'attracted' &&
    brain.search.completeApproach &&
    (hold === 'always' ||
      ((hold === 'courier-focus' || (hold === 'gate-press' && holdsFocus)) &&
        brain.focusId === 1 &&
        sys.world.tick < (brain.focusUntil ?? 0)))
  )
    return;
  const seen = sys.humanPerception!.closest(
    e,
    brain.mode === 'chase' ? brain.targetId : 0,
    sys.world.tick < brain.ignoreUntil ? brain.ignoreId : 0,
  );
  if (seen && sight(sys, e, b, brain, seen)) return;
  if (brain.mode === 'chase') startSearch(sys, e, brain, { x: brain.seenX, z: brain.seenZ }, { x: brain.headingX, z: brain.headingZ });
  else herdCue(sys, e, brain);
}
/**
 * Herd cue: an infected that SEES another infected chasing or biting (cone + LOS) snaps toward
 * the attacker's running direction (~0.3 s), then looks again; with no human in view it follows that heading for a
 * few seconds. Sight only: the cue is a visible attacker, so chains propagate naturally.
 */
export function herdCue(sys: AwarenessContext, e: EntitySnapshot, brain: HumanBrain): void {
  // A visible victim may interrupt an approach; another infected's heading must not erase its authored destination.
  if (brain.mode === 'attracted' && brain.search.completeApproach) return;
  cueQuery.x = e.transform.x;
  cueQuery.z = e.transform.z;
  cueQuery.r = sys.humanPerception!.rangeM;
  sys.world.spatial.query(cueQuery, cueNeighbors, false);
  // Sort only potential cues, retaining the original lowest-ID visible choice.
  let count = 0;
  for (const id of cueNeighbors) {
    const other = sys.world.entities.get(id),
      ob = other?.infected?.human;
    if (
      other &&
      other !== e &&
      ob &&
      other.health.current > 0 &&
      (ob.mode === 'chase' || ob.mode === 'bite' || other.infected!.state === 'attack')
    )
      cueNeighbors[count++] = id;
  }
  cueNeighbors.length = count;
  cueNeighbors.sort((a, b) => a - b);
  for (const id of cueNeighbors) {
    const other = sys.world.entities.get(id),
      ob = other?.infected?.human;
    if (
      !other ||
      other === e ||
      !ob ||
      other.health.current <= 0 ||
      (ob.mode !== 'chase' && ob.mode !== 'bite' && other.infected!.state !== 'attack')
    )
      continue;
    if (!sys.humanPerception!.sees(e, other.transform)) continue;
    const v = other.locomotion,
      speed = v ? dHypot(v.vx, v.vz) : 0;
    brain.cueYaw = speed > 0.3 ? -dAtan2(v!.vz, v!.vx) : other.transform.yaw;
    brain.cueUntil = sys.world.tick + 24;
    brain.cueSource = other.id;
    brain.looking = true;
    brain.lookYaw = brain.cueYaw;
    return;
  }
}
export function sight(sys: AwarenessContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain, seen: HumanTarget): boolean {
  const tick = sys.world.tick,
    heard = !sys.humanPerception!.sees(e, seen.position);
  if (brain.mode === 'chase' && brain.targetId === seen.id) {
    const dx = seen.position.x - brain.seenX,
      dz = seen.position.z - brain.seenZ,
      d = dHypot(dx, dz);
    if (d > 0.05) {
      brain.headingX = dx / d;
      brain.headingZ = dz / d;
    }
  } else {
    // A fresh sighting from calm: a brief readable "notice" beat (stop, snap toward the human), then the run.
    // Searching infected are already hunting and re-acquire without it.
    const reacting = brain.mode === 'wander' || (brain.mode === 'search' && brain.distractionId !== 0) || brain.mode === 'attracted';
    if (reacting) {
      brain.pauseUntil = tick + (heard ? hearingReactionTicks : 12 + (brain.reaction ?? 0));
      brain.looking = true;
      brain.lookYaw = -dAtan2(seen.position.z - e.transform.z, seen.position.x - e.transform.x);
    }
    brain.hearingUntil = heard && reacting ? tick + hearingReactionTicks : 0;
    brain.headingX = brain.headingZ = 0;
    brain.distractionId = 0;
    brain.cueUntil = 0;
    alerted(sys, e, seen.id, heard ? 'hearing' : 'sight');
  }
  brain.mode = 'chase';
  b.state = 'chase';
  brain.targetId = seen.id;
  brain.seenX = seen.position.x;
  brain.seenZ = seen.position.z;
  brain.seenTick = tick;
  return true;
}
/** The courier moved less than 1 m/s this tick. */
export function courierStill(sys: AwarenessContext): boolean {
  // AI runs before physics: use the controller's prepared step, not the previous pose.
  const step = sys.world.systems.player?.locomotion.displacement;
  return !!step && dHypot(step.x, step.z) * 60 < 1;
}
export function startSearch(
  sys: AwarenessContext,
  e: EntitySnapshot,
  brain: HumanBrain,
  origin: { x: number; z: number },
  heading: { x: number; z: number },
): void {
  const b = e.infected!,
    [low, high] = campaignTuning.infected.search.durationS,
    rng = agentRng(e);
  planSearch(brain.search, rng, sys.infectedNav, sys.world.tick, origin, heading, ticks(low + rng.next() * (high - low)));
  brain.mode = 'search';
  b.state = 'search';
  brain.targetId = 0;
  brain.looking = false;
  brain.pauseUntil = 0;
  brain.episodes++;
}
