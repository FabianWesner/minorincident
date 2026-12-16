/** The target commitment numbers shared by both infected brains (rule and rationale: targetChoice.ts). Leaf module. */
import { campaignTuning } from '../../../data/campaignTuning';
import { ticks } from '../../../core/maths';

export const targetChoice = {
  /** A target is kept at least this long before a nearer one may take over (s). */
  minLockS: 1.5,
  /** ...and then only when the other is at least this much nearer (m; the human brain's hysteresis). */
  switchM: campaignTuning.infected.switchHysteresisM,
  /** Re-evaluation cadence of the archetype brain (ticks; the human brain's own 0.25 s look). */
  cadenceTicks: 15,
} as const;

/** Whether `lockedAt` still holds the current target this tick. */
export function lockHeld(tick: number, lockedAt: number | undefined): boolean {
  return lockedAt !== undefined && tick - lockedAt < ticks(targetChoice.minLockS);
}

