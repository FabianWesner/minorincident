/** Optional per-figure gait style (crowds). Defaults reproduce the courier exactly. */
export interface GaitStyle {
  /** Offset the intended landing on narrow supports, in world metres. */
  plantOffset?: { x: number; z: number };
  /** Stance fraction of the gait cycle (default .52 - .25 * run). */
  stance?: number;
  /** Swing knee peak multiplier (default 1). */
  knee?: number;
  /** Dragged foot (0 = left, 1 = right) and how much it drags (0..1): low knee, low clearance, toes scraping. */
  dragFoot?: number;
  drag?: number;
  /** Longest gait swing (s): an early (out-of-reach) release lands in time instead of hanging for the rest of the cycle. */
  maxSwing?: number;
  /** Locomotion cycles/s; phase and contacts use the same distance-derived stride. */
  stepRate?: number;
  /** Swing clearance ceiling in world metres for large, heavy figures. */
  maxLift?: number;
  /** Stable hip height above the actor's ground, in metres (heavy locomotion). */
  pelvisHeight?: number;
  /** Heel strike/toe-off roll gain; broad creature soles plant flat. */
  footRoll?: number;
  /** Shoe support distances from the ankle and first touchdown time on braking. */
  shoe?: { heel: number; toe: number; brakeS: number };
}

export const movingStepSeconds = 0.14;

/** A turn step immediately before toe-off would plant behind the body and
 * require a second swing. Let the upcoming stride take the new heading. */
export function strideHandlesTurn(
  gait: { phase: number; stance: number; stride: number; speed: number },
  secondFoot: boolean,
): boolean {
  const phase = (gait.phase + (secondFoot ? 0.5 : 0)) % 1;
  const toRelease = (gait.stance - phase) * gait.stride;
  return toRelease >= 0 && toRelease <= gait.speed * movingStepSeconds;
}
