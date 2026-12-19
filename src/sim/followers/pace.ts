import { dHypot } from '../../core/deterministicMath';
import { survivorFollow } from '../../data/survivorRoster';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Point } from '../npc/types';
import { dist } from '../../core/maths';
import { isLiveInfected } from '../../core/liveInfected';
import type { PaceRule } from './types';

/**
 * Follower pace and combat state: the shared escort combat test, the perceived courier pace (eased through her
 * momentary stops) and the escort catch-up factor. Survivors, the follow-speed clamp and defence read them from here.
 */

/** The shared follower combat state: a visible threat near the follower or courier. */
export function followerInCombat(world: SimWorld, follower: EntitySnapshot): boolean {
  const player = world.entities.get(1);
  if (!player) return false;
  const f = survivorFollow;
  return world.systems.infected!.active.some(
    o =>
      isLiveInfected(o) &&
      ((dist(o.transform, follower.transform) <= f.coverM && world.systems.infected!.nav.visible(follower.transform, o.transform, 0)) ||
        (dist(o.transform, player.transform) <= f.waitCallM && world.systems.infected!.nav.visible(player.transform, o.transform, 0))),
  );
}
/** Per-tick easing of the perceived courier pace (time constant 0.6 s). */
const paceEase = 1 / 36;
/** Rise with the courier at once; ease off when she slows or stops. */
export function courierPace(s: { pace?: { x: number; z: number; tick: number } }, v: Point, tick: number): { x: number; z: number } {
  const last = s.pace;
  if (!last || tick - last.tick > 1 || dHypot(v.x, v.z) >= dHypot(last.x, last.z) * (1 - paceEase)) s.pace = { x: v.x, z: v.z, tick };
  else s.pace = { x: last.x + (v.x - last.x) * paceEase, z: last.z + (v.z - last.z) * paceEase, tick };
  return s.pace;
}

/** Escort catch-up: 1.05x the courier inside the 2-5 m band; past 4.3 m behind (a detour or corner left it at the
 * band edge) 1.2x, so an out-of-band run closes inside the PO's 2 s tolerance (a 1.05x close of 1 m took ~4.4 s); past
 * 6 m (a survivor just found, or one left behind by a fight) 1.35x (PO 12-17: "make sure that they immediately start
 * walking faster"; 1.2x closed a 4 m lag at 0.9 m/s). */
export function escortCatchUp(behind: number): number {
  return behind > 6 ? 1.35 : behind > 4.3 ? 1.2 : 1.05;
}

/** The band's catch-up limit (m/s) behind a courier moving at `courierMs`: her pace times `escortCatchUp`, and out of the
 * band (past 4.3 m) never below the band's own run pace, so a survivor that fell behind a walking courier does not
 * crawl back at her walk (PO 12-17). */
export function bandCatchUpMs(courierMs: number, behind: number, runMs: number): number {
  const k = courierMs * escortCatchUp(behind);
  return behind > 4.3 ? Math.max(runMs, k) : k;
}

/** The one pace of a planned follower (m/s): the rule's base pace (or, with `courierK`, the courier's pace scaled, never
 * below the base) plus its catch-up ramp for the gap to the slot (or the courier), capped by `capMs` or, near a moving
 * courier, by her pace times the band factor. */
export function planPace(rule: PaceRule, gapToSlot: number, courierSpeed: number, gapToCourier: number): number {
  const band = rule.courier,
    ramp = rule.ramp,
    gap = rule.rampFrom === 'courier' ? gapToCourier : gapToSlot;
  const cap =
    band && courierSpeed > band.movingMs && gapToCourier <= band.withinM
      ? courierSpeed * (gapToCourier > band.splitM ? band.farK : band.nearK)
      : (rule.capMs ?? Infinity);
  const extra = ramp && gap > ramp.fromM ? (gap - ramp.fromM) * ramp.perM : 0;
  return Math.min(cap, rule.courierK !== undefined ? Math.max(rule.baseMs, courierSpeed * rule.courierK + extra) : rule.baseMs + extra);
}

/** "She travels" with a hysteresis: on after `onTicks` above `onMs`, off after `offTicks` below `offMs`; in between the
 * answer holds. A plan that lays one formation for a walking courier and another for a standing one switches on this
 * instead of her instantaneous speed: a fighting courier crosses any single threshold several times a second, and each
 * crossing re-laid every follower's place (figure-ai review: L8 rear followers ran to and fro between two spots 6 m
 * apart). */
export const travelSwitch = { onMs: 1.5, onTicks: 30, offMs: 0.5, offTicks: 60 } as const;
export interface TravelState {
  travelling: boolean;
  /** Tick since which the opposite condition has held without a break; -1 while it does not hold. */
  since: number;
  tick: number;
}
export const travelState = (): TravelState => ({ travelling: false, since: -1, tick: -1 });
/** Whether the courier travels, sampled once per tick (repeat calls in a tick return the same answer). */
export function courierTravels(state: TravelState, speedMs: number, tick: number): boolean {
  if (state.tick === tick) return state.travelling;
  // A gap in the samples (the plan did not run) starts the clock again.
  if (tick - state.tick > 1) state.since = -1;
  state.tick = tick;
  const opposite = state.travelling ? speedMs < travelSwitch.offMs : speedMs > travelSwitch.onMs;
  if (!opposite) state.since = -1;
  else {
    if (state.since < 0) state.since = tick;
    if (tick - state.since >= (state.travelling ? travelSwitch.offTicks : travelSwitch.onTicks)) {
      state.travelling = !state.travelling;
      state.since = -1;
    }
  }
  return state.travelling;
}
