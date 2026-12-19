/**
 * Courier knockdown guard (motionTimings.courierKnockdownGuard): while the courier is down, getting up or has not yet
 * stood for 1 s, contact specials (Alpha grabs, pounces, slams, herd dives, animal moves) cannot start or land on her
 * and no hit may replace her knockdown. Normal hits still land at half damage while she is down (Damage.react).
 */
import { courierKnockdownGuard } from '../../data/motionTimings';
import { ticks } from '../../core/maths';
import type { EntitySnapshot } from '../world/types';

/** True while the courier is down or within the protected 1 s after standing. */
export function courierProtected(target: EntitySnapshot | undefined, tick: number): boolean {
  if (!target || target.id !== 1) return false;
  const s = target.survivor;
  if (!s) return false;
  return tick < (s.knockdownGuardUntil ?? 0) || (!!s.knockdown && tick < s.knockdown.until);
}
/** Extend the guard deadline after an authored knockdown/grab hold (the body stays protected until 1 s after rising). */
export function extendCourierGuard(target: EntitySnapshot, until: number): void {
  if (target.id !== 1 || !target.survivor) return;
  target.survivor.knockdownGuardUntil = Math.max(
    target.survivor.knockdownGuardUntil ?? 0,
    until + ticks(courierKnockdownGuard.standS),
  );
}
