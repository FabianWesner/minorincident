/** The calm before the breach: Nadia's round of the zoo, and when who speaks. */
import type { Point } from '../../../sim/npc/types';

/** One-way perimeter loop on the public lanes, ending at the ticket-gate approach. */
export const guideRoute: Point[] = [
  { x: -24, z: 64 },
  { x: -24, z: 0 },
  { x: 24, z: 0 },
  { x: 24, z: 64 },
  { x: 0, z: 64 },
  { x: 0, z: 70 },
];
export const guideIntroTicks = 4 * 60,
  guideRestTicks = 15 * 60,
  guideMaxCalmTicks = 180 * 60;
/** PO 2026-11-26 ("This 'follow Nadia' doesn't lead to anywhere. Just skip these non-sense first 2 minutes"): no guided tour; the gates break this long after arrival. */
export const arrivalCalmTicks = 20 * 60;
/** Seconds after her arrival at which the Major speaks to her even if she does not come to him. */
export const haleGreetsS = 9;
/** Seconds after her arrival at which Nadia finds that they are safe. */
export const safeLineS = 16.5;
export const guideRemarks: { at: Point; radius: number; bit: number; line: string }[] = [
  { at: { x: 24, z: 32 }, radius: 18, bit: 8, line: 'L8.nadia-zebra-pass' },
  { at: { x: -24, z: 32 }, radius: 18, bit: 64, line: 'L8.nadia-elephant-pass' },
];
/** From where she arrives towards the Major, past the corner of the ticket house. */
export const entranceYaw = -0.78;
