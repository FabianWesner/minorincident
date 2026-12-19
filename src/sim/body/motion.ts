/**
 * Human motion windows from the shared timing table (data/motionTimings.ts, PO 12-19): who falls like a human, the natural
 * knockdown and get-up windows, and the movement share while getting up. Below sim/world, sim/locomotion and sim/combat.
 */
import { getUpGait, getUpS, humanKnockdown, knockdownS } from '../../data/motionTimings';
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
  handsTicks = ticks(humanKnockdown.handsS),
  kneesTicks = ticks(humanKnockdown.kneesS);
/** A knockdown of a human body lasts at least the natural knockdown-to-standing (data/motionTimings `knockdownS`);
 * other bodies (animals, Alphas, the Mega) keep their authored ticks. */
export function knockdownTicksFor(e: EntitySnapshot, authored: number): number {
  return fallsLikeHuman(e) ? Math.max(authored, knockdownTicksNatural) : authored;
}
/** Heavy-reaction window for a human knockdown: the tick it may move again (pushing onto the hands done) and its end. */
export function humanKnockdownWindow(tick: number): { until: number; staggerUntil: number; downS: number } {
  return {
    until: tick + knockdownTicksNatural,
    staggerUntil: tick + knockdownTicksNatural - riseTicks + handsTicks,
    // The view plays its 0.7 s knockdown, holds `downS`, then the get-up over the rest (getUpSpan).
    downS: humanKnockdown.fallS + humanKnockdown.groundS - 0.7,
  };
}
/** Locomotion share while a human body gets up (data/motionTimings getUpGait): none on the hands, a slow crawl on the
 * knees, a stagger while standing up. 1 outside a get-up. The courier's knockdown is handled by its controller. */
export function riseGait(e: EntitySnapshot, tick: number): number {
  const r = e.combat?.reaction;
  if (!r?.heavy || tick >= r.until || e.id === 1 || e.health.current <= 0 || !fallsLikeHuman(e)) return 1;
  const start = r.until - riseTicks;
  if (tick < start) return 1;
  if (tick < start + handsTicks) return getUpGait.hands;
  return tick < start + handsTicks + kneesTicks ? getUpGait.knees : getUpGait.stand;
}

