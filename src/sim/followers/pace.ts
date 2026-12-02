import { dHypot } from '../../core/deterministicMath';
import { survivorFollow } from '../../data/survivorRoster';
import type { SimWorld } from '../world/SimWorld';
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
  return world.infected!.active.some(
    o =>
      isLiveInfected(o) &&
      ((dist(o.transform, follower.transform) <= f.coverM && world.infected!.nav.visible(follower.transform, o.transform, 0)) ||
        (dist(o.transform, player.transform) <= f.waitCallM && world.infected!.nav.visible(player.transform, o.transform, 0))),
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
 * band edge) 1.2x, so an out-of-band run closes inside the PO's 2 s tolerance (a 1.05x close of 1 m took ~4.4 s). */
export function escortCatchUp(behind: number): number {
  return behind > 4.3 ? 1.2 : 1.05;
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

/** A defending survivor's run pace (m/s): the level's column pace, a limp when injured, else the survivors' run. */
export function defencePace(column: boolean, injured: boolean): number {
  return column ? survivorFollow.columnMs : injured ? survivorFollow.limpMs : survivorFollow.runMs;
}
