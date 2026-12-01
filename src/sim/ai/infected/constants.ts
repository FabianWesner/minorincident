export const l1Ticks = (seconds: number) => Math.round(seconds * 60);
export const provokeTicks = 12 * 60;
/** Focus bias (metres) a courier hit gives her over survivors for the provocation window. */
export const provokeFocusBiasM = 12,
  provokeEngageM = 8,
  provokeFocusTicks = 4 * 60;
export const hearingReactionTicks = 15,
  hearingTurnRadS = 14;
export const lungeActiveTicks = 30;
/** Bound prediction so moving couriers cannot make an unbounded lunge. */
export const movingReachBudget = 1.6;
/** Bodies wider than this route on the wide grid where one exists. */
export const wideBodyRadius = 0.4;
