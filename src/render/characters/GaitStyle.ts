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
  /** Shoes come off and onto the road over a few frames: no jump of a dragged foot's toes or of a standing step's last frame. */
  softSteps?: boolean;
  /** Longest gait swing (s): an early (out-of-reach) release lands in time instead of hanging for the rest of the cycle. */
  maxSwing?: number;
  /** Locomotion cycles/s; phase and contacts use the same distance-derived stride. */
  stepRate?: number;
  /** How high a running boot may swing, in world metres: the thigh comes up with it (default 0.14 of the figure's scale). */
  highStep?: number;
  /** Swing clearance ceiling in world metres for large, heavy figures. */
  maxLift?: number;
  /** Clearance while a crowd shoe is unlocked, including the first tick of a turn. */
  minLift?: number;
  /** Stable hip height above the actor's ground, in metres (heavy locomotion). */
  pelvisHeight?: number;
  /** How far the hips run on over the planted shoes, in metres (the landing of a leap). */
  pelvisAhead?: number;
  /** Set each foot this far outside its rest line, in metres, and push the knees out over it (squat of a heavy body). */
  widen?: number;
  kneeOut?: number;
  /** Heel strike/toe-off roll gain; broad creature soles plant flat. */
  footRoll?: number;
  /** How far the drawn sole reaches in front of and behind the ankle, before scale: the foot rolls over these edges
   * (default: the courier's shoe). */
  toe?: number;
  heel?: number;
  /** Shoe support distances from the ankle and first touchdown time on braking. */
  shoe?: { heel: number; toe: number; brakeS: number };
}

export const movingStepSeconds = 0.14;

/** A turn step immediately before toe-off would plant behind the body and
 * require a second swing. Let the upcoming stride take the new heading. */
export function strideHandlesTurn(gait: { phase: number; stance: number; stride: number; speed: number }, secondFoot: boolean): boolean {
  const phase = (gait.phase + (secondFoot ? 0.5 : 0)) % 1;
  const toRelease = (gait.stance - phase) * gait.stride;
  return toRelease >= 0 && toRelease <= gait.speed * movingStepSeconds;
}

/** Resting toe-out per foot (radians); twist limits that trigger a step, and the pivot clamp beyond which a locked foot must yaw. */
export const DEG = Math.PI / 180;
export const toeOut = 0.09,
  twistStep = 24 * DEG,
  twistStepMoving = 32 * DEG,
  twistPivot = 70 * DEG;
