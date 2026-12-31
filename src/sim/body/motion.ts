/**
 * Human motion windows from the shared timing table (data/motionTimings.ts, PO 12-19): who falls like a human, the natural
 * knockdown and get-up windows, and planted feet during recovery. Below sim/world, sim/locomotion and sim/combat.
 */
import { getUpS, humanKnockdown, knockdownS } from '../../data/motionTimings';
import { humanInfected } from '../../data/infected';
import { ticks } from '../../core/maths';
import type { EntitySnapshot } from '../world/types';

const humanInfectedIds = new Set(humanInfected.filter(d => !d.alpha).map(d => d.id));
/** Bodies with a human fall: the courier, people (not enclosure animals) and the humanoid, non-Alpha infected. */
export function fallsLikeHuman(e: EntitySnapshot): boolean {
  if (e.id === 1) return true;
  if (e.infected) return humanInfectedIds.has(e.archetype);
  return !!e.civilian && !e.civilian.enclosureAnimal;
}

const knockdownTicksNatural = ticks(knockdownS),
  riseTicks = ticks(getUpS),
  handsTicks = ticks(humanKnockdown.handsS);
/** A knockdown of a human body lasts at least the natural knockdown-to-standing (data/motionTimings `knockdownS`);
 * other bodies (animals, Alphas, the Mega) keep their authored ticks. */
export function knockdownTicksFor(e: EntitySnapshot, authored: number): number {
  return fallsLikeHuman(e) ? Math.max(authored, knockdownTicksNatural) : authored;
}
/** Heavy-reaction window for a human knockdown: stagger and animation deadlines. */
export function humanKnockdownWindow(tick: number): { until: number; staggerUntil: number; downS: number } {
  return {
    until: tick + knockdownTicksNatural,
    staggerUntil: tick + knockdownTicksNatural - riseTicks + handsTicks,
    // The view plays its 0.7 s knockdown, holds `downS`, then the get-up over the rest (getUpSpan).
    downS: humanKnockdown.fallS + humanKnockdown.groundS - 0.7,
  };
}
/** Largest contact, separation or knockback step applied to the courier per tick (m); larger authored shoves spread over ticks. */
export const maxContactStepM = 0.12;
/** The fastest a person on foot goes, his own step and all pushes of a crowd together (m/s): a follower catching up with a running courier. */
export const maxPersonMs = 6;
/** Largest separation step for a non-infected body in a continuous knockback/fall slide (m). */
export const maxBodyStepM = 0.15;
/** Alive and past every knockdown: he stands or walks again. */
export function backOnFeet(e: EntitySnapshot, tick: number): boolean {
  if (e.health.current <= 0 || e.infectionRise || e.civilian?.state === 'down' || e.civilian?.state === 'rising') return false;
  const heavy = e.combat?.reaction?.heavy ? e.combat.reaction.until : 0;
  return (
    tick >=
    Math.max(heavy, e.combat?.staggerUntil ?? 0, e.survivor?.knockdown?.until ?? 0, e.civilian?.knockedUntil ?? 0, e.escort?.knockedUntil ?? 0)
  );
}
/** Only the get-up plants the feet. Falling bodies still resolve their landing and crowd contacts. */
export function feetPlanted(e: EntitySnapshot, tick: number): boolean {
  if (
    e.health.current <= 0 ||
    e.attachedTo !== undefined ||
    e.passengerOf !== undefined ||
    e.infected?.thrownBy !== undefined ||
    e.infected?.vault
  )
    return false;
  if (e.infectionRise && tick < e.infectionRise.until) return true;
  const until = Math.max(e.survivor?.knockdown?.until ?? 0, e.civilian?.knockedUntil ?? 0, e.escort?.knockedUntil ?? 0);
  if (tick >= until - riseTicks && tick < until) return true;
  // Match CrowdFigures and CivilianBatch, including a recovery that starts with the fall already over.
  const r = e.combat?.reaction;
  return !!r?.heavy && tick < r.until && tick >= r.started + ticks(0.7 + (r.downS ?? 0)) && fallsLikeHuman(e);
}
