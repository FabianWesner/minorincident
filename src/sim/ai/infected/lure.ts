/**
 * The corgi lure on the shared human brain: a live `noiseTarget` pointing at the companion pulls ordinary infected to
 * the corgi for the zone's five seconds. Committed strikes and grabs finish first; downed, rising, pinned, stunned,
 * burning and scripted bodies keep their own state. A courier hit or a courier standing inside `breakM` releases that
 * body to attack her. On expiry the pre-lure intent (mode, target and its memory) resumes.
 */
import { dAtan2, dHypot } from '../../../core/deterministicMath';
import { Status } from '../../status/Status';
import type { EntitySnapshot } from '../../world/types';
import type { HumanBrain } from '../Search';
import type { InfectedState } from '../types';
import { place } from './bodies';
import type { HumanBrainContext } from './humanBrain';
import { steerHuman } from './routing';

/** Within this distance of the courier a lured body turns on her instead of the corgi. */
export const lureBreakM = 1.2;
/** Gap kept around the corgi's body while crowding. */
const crowdGapM = 0.35;

/** States that keep their own behaviour and are never recruited by a lure. */
export function lureProtected(e: EntitySnapshot, b: InfectedState, tick: number): boolean {
  if (b.scripted || b.specialAttack || b.recoverAt >= 0 || e.emerging || e.infectionRise) return true;
  if (Status.stunned(e, tick)) return true;
  if (e.combat?.reaction && tick < e.combat.reaction.until) return true;
  return !!e.combat?.statuses.some(
    status => status.expires > tick && (status.kind === 'pinned' || status.kind === 'burning'),
  );
}
/** Transient hit reaction: a recruited body holds still instead of reverting to its old target. */
function reacting(e: EntitySnapshot, tick: number): boolean {
  return !!e.combat?.reaction && tick < e.combat.reaction.until;
}

/** Leave the lure: restore the intent that owned the body before it, keeping its target and search memory. */
export function endHumanLure(e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  if (brain.mode !== 'lured') {
    if (brain.lureMode !== undefined) delete brain.lureMode;
    return;
  }
  const mode = brain.lureMode ?? 'wander';
  delete brain.lureMode;
  brain.mode = mode;
  brain.cueUntil = 0;
  b.state = mode === 'chase' ? 'chase' : mode === 'search' ? 'search' : mode === 'attracted' ? 'attracted' : 'wander';
  e.combat!.attacking = false;
}

/** Clear a retained lure when a checkpoint discards the active effect zones. */
export function clearHumanLure(e: EntitySnapshot): void {
  const b = e.infected,
    brain = b?.human;
  if (!b || !brain) return;
  if (brain.mode === 'lured') {
    const mode = brain.lureMode ?? 'wander';
    delete brain.lureMode;
    brain.mode = mode;
    b.state = mode === 'chase' ? 'chase' : mode === 'search' ? 'search' : mode === 'attracted' ? 'attracted' : 'wander';
    e.combat!.attacking = false;
  } else if (brain.lureMode !== undefined) delete brain.lureMode;
}

function resumeAfterLure(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  if (brain.mode !== 'lured') {
    if (brain.lureMode !== undefined) delete brain.lureMode;
    return;
  }
  endHumanLure(e, b, brain);
  const restored: string = brain.mode;
  if (restored !== 'chase') return;
  const target = brain.targetId ? sys.world.entities.get(brain.targetId) : undefined;
  if (!target || target.health.current <= 0 || target.hidden) return;
  brain.seenX = target.transform.x;
  brain.seenZ = target.transform.z;
  brain.seenTick = sys.world.tick;
  brain.looking = false;
  brain.pauseUntil = 0;
  e.transform.yaw = -dAtan2(target.transform.z - e.transform.z, target.transform.x - e.transform.x);
}

/** One lure tick for an ordinary human infected: owned, released (it just ended) or none (not lured). */
export function updateHumanLure(sys: HumanBrainContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): 'owned' | 'released' | 'none' {
  const tick = sys.world.tick,
    noise = e.noiseTarget,
    target = noise && tick < noise.until ? sys.world.entities.get(noise.id) : undefined,
    active =
      !!target?.companion &&
      target.health.current > 0 &&
      !target.hidden &&
      target.passengerOf === undefined &&
      !target.companion.riding &&
      target.companion.state !== 'hide';
  // Only clean our own companion lure here; unrelated expired noise targets keep their existing phase timing.
  if (noise && tick >= noise.until && brain.mode === 'lured') delete e.noiseTarget;
  if (!active) {
    const was = brain.mode === 'lured';
    resumeAfterLure(sys, e, b, brain);
    return was ? 'released' : 'none';
  }
  if (lureProtected(e, b, tick)) {
    if (reacting(e, tick) && !b.specialAttack && !b.recoverAt && !e.emerging && !e.infectionRise) {
      if (brain.mode !== 'lured') return 'none';
      // A run of ally fire must not turn a lured body back onto the courier while it flinches.
      b.state = 'chase';
      e.combat!.attacking = false;
      place(sys, e);
      return 'owned';
    }
    const was = brain.mode === 'lured';
    resumeAfterLure(sys, e, b, brain);
    return was ? 'released' : 'none';
  }
  const courier = sys.world.entities.get(1)!,
    courierProvoked = !!b.provoked && b.provoked.id === courier.id && tick < b.provoked.until,
    courierNear =
      courier.health.current > 0 &&
      !courier.hidden &&
      dHypot(courier.transform.x - e.transform.x, courier.transform.z - e.transform.z) <= lureBreakM;
  if (courierProvoked || courierNear) {
    // The courier's hit (provoke already started its chase) or her body at arm's reach releases this one to fight her.
    delete e.noiseTarget;
    const was = brain.mode === 'lured';
    if (was) {
      delete brain.lureMode;
      brain.mode = 'chase';
      brain.targetId = courier.id;
      brain.pauseUntil = 0;
      brain.looking = false;
      brain.hasGoal = false;
      brain.distractionId = 0;
      brain.cueUntil = 0;
      brain.ignoreId = 0;
      brain.ignoreUntil = 0;
      brain.seenX = courier.transform.x;
      brain.seenZ = courier.transform.z;
      brain.seenTick = tick;
      b.state = 'chase';
    } else delete brain.lureMode;
    return was ? 'released' : 'none';
  }
  if (brain.mode !== 'lured') {
    brain.lureMode ??= brain.mode === 'attack' || brain.mode === 'bite' ? 'wander' : brain.mode as Exclude<HumanBrain['mode'], 'lured' | 'attack' | 'bite'>;
    brain.mode = 'lured';
  }
  brain.cueUntil = 0;
  b.state = 'chase';
  e.combat!.attacking = false;
  const dx = target.transform.x - e.transform.x,
    dz = target.transform.z - e.transform.z,
    distance = dHypot(dx, dz),
    stop = (target.combat?.radius ?? 0.35) + (e.combat?.radius ?? 0.35) + crowdGapM;
  if (distance > stop) steerHuman(sys, e, brain, target.transform, brain.runSpeed, false, true);
  else if (distance > 0.001) e.transform.yaw = -dAtan2(dz, dx);
  place(sys, e);
  return 'owned';
}
