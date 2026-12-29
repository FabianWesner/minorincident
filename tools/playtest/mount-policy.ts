/**
 * Riding decisions for the courier bicycle and the motorbike (g-driver-bike). Pure: the session feeds what the player sees
 * (own position, the objective ring, drawn enemies, a visible parked bike) and executes the returned step with real keys.
 *
 * Mounted, the bike has local controls (W throttle, S brake/reverse, A/D steer, E gets off), so the on-foot driver's
 * camera-relative WASD and ground clicks leave it rocking in place (pre-deploy QA 2026-12-15, L10 `cure-complex`).
 * A player rides toward the objective, gets off for the last metres or an interaction, gets off when the bike is
 * blocked by a crowd or makes no headway, and gets back on when the next stretch is a long ride again.
 */
type Point = { x: number; z: number };
export type DismountReason = 'near-goal' | 'interaction' | 'no-goal' | 'threat' | 'stalled';
export type MountStep =
  | { action: 'ride' }
  | { action: 'dismount'; reason: DismountReason }
  | { action: 'walk-to-mount'; mount: Point & { id: number } }
  | { action: 'mount'; mount: Point & { id: number } }
  | null;
export interface MountedView {
  nowMs: number;
  speed: number;
  ring: Point | null;
  ringDist: number | null;
  /** A relevant interaction prompt (the objective's E) is on screen. */
  interaction: boolean;
  /** Drawn, living enemies' distances. */
  enemyDistances: number[];
}
export interface OnFootView {
  nowMs: number;
  ring: Point | null;
  ringDist: number | null;
  enemyDistances: number[];
  parked: (Point & { id: number; d: number; fallen: boolean }) | null;
}
/** Gets off within this distance of a ring: rings are walked into, a bike arcs round them (turn radius 1.6-6 m). Matches the
 * on-foot interaction approach range (interaction-approach.ts `approachRangeM`), which takes over from there. */
export const dismountNearM = 8;
/** Remounting pays off only for a long stretch (the bike is ~1.7x running speed, mounting costs a detour and a press). */
export const remountMinGoalM = 40;
/** Remount reach: the game's mount range is 1.5 m (bicycle) / 1.7 m (motorbike). */
export const mountReachM = 1.4;
export const stallMs = 15_000;
export const noGoalMs = 4_000;
export const threatM = 6;
export const threatMs = 1_500;
export const remountGiveUpMs = 20_000;
/** Reasons after which the same objective is better finished on foot. */
const staysOff = new Set<DismountReason>(['near-goal', 'interaction', 'stalled', 'no-goal']);

export class MountRider {
  private best = Infinity;
  private progressAt = 0;
  private bestRing: Point | null = null;
  private noGoalSince: number | null = null;
  private threatSince: number | null = null;
  private lastDismount: { reason: DismountReason; ring: Point | null } | null = null;
  private remountSince: number | null = null;
  private mountedBefore = false;

  reset(): void {
    Object.assign(this, new MountRider());
  }

  /** While riding: keep riding toward the objective or name why to get off. */
  mounted(v: MountedView): MountStep {
    if (!this.mountedBefore) this.remounted();
    this.mountedBefore = true;
    if (!v.ring || v.ringDist === null) {
      this.noGoalSince ??= v.nowMs;
      return v.nowMs - this.noGoalSince >= noGoalMs ? this.dismount('no-goal', v.ring) : { action: 'ride' };
    }
    this.noGoalSince = null;
    if (!this.bestRing || Math.hypot(v.ring.x - this.bestRing.x, v.ring.z - this.bestRing.z) > 8) {
      this.bestRing = { ...v.ring };
      this.best = v.ringDist;
      this.progressAt = v.nowMs;
    }
    if (v.ringDist < this.best - 3) {
      this.best = v.ringDist;
      this.progressAt = v.nowMs;
    }
    if (v.interaction) return this.dismount('interaction', v.ring);
    if (v.ringDist <= dismountNearM) return this.dismount('near-goal', v.ring);
    // Held up by a crowd: a stopped bike with an infected at the wheel is fought on foot (the bicycle cannot attack).
    const blocked = Math.abs(v.speed) < 1.5 && v.enemyDistances.some(d => d <= threatM);
    this.threatSince = blocked ? (this.threatSince ?? v.nowMs) : null;
    if (this.threatSince !== null && v.nowMs - this.threatSince >= threatMs) return this.dismount('threat', v.ring);
    if (v.nowMs - this.progressAt >= stallMs) return this.dismount('stalled', v.ring);
    return { action: 'ride' };
  }

  /** On foot: get back on a visible parked bike when the objective is a long ride away again. */
  onFoot(v: OnFootView): MountStep {
    if (this.mountedBefore && !this.lastDismount) {
      // Knocked off (contact, crash) or a scripted dismount: the same objective is still a ride away.
      this.lastDismount = { reason: 'threat', ring: v.ring };
    }
    this.mountedBefore = false;
    const ring = v.ring,
      parked = v.parked;
    if (!ring || v.ringDist === null || !parked) return this.giveUp();
    const last = this.lastDismount;
    const sameObjective = !!last?.ring && Math.hypot(ring.x - last.ring.x, ring.z - last.ring.z) <= 20;
    if (last && staysOff.has(last.reason) && sameObjective) return null;
    if (v.ringDist < remountMinGoalM || v.enemyDistances.some(d => d <= 10)) return this.giveUp();
    // Going back for it must not cost more than it saves: the bike lies roughly on the way, or close.
    const detour = parked.d + Math.hypot(ring.x - parked.x, ring.z - parked.z) - v.ringDist;
    if (detour > Math.min(25, v.ringDist * 0.3)) return this.giveUp();
    this.remountSince ??= v.nowMs;
    if (v.nowMs - this.remountSince >= remountGiveUpMs) {
      // A bike we cannot reach (fenced off, no-bike zone): finish this objective on foot.
      this.lastDismount = { reason: 'stalled', ring: { ...ring } };
      this.remountSince = null;
      return null;
    }
    const mount = { id: parked.id, x: parked.x, z: parked.z };
    return parked.d <= mountReachM ? { action: 'mount', mount } : { action: 'walk-to-mount', mount };
  }

  private dismount(reason: DismountReason, ring: Point | null): MountStep {
    this.lastDismount = { reason, ring: ring && { ...ring } };
    this.threatSince = null;
    return { action: 'dismount', reason };
  }

  /** Remounting resumes after a successful mount; clear the stale reason so the next dismount is judged on its own. */
  remounted(): void {
    this.lastDismount = null;
    this.remountSince = null;
    this.best = Infinity;
    this.bestRing = null;
  }

  private giveUp(): null {
    this.remountSince = null;
    return null;
  }
}
