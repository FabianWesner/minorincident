/** Ids this level gives its navigation blockers; they are saved, so keep the numbers. tests/engine/mission-id-ranges.test.ts checks overlaps. */
export const blockerIds = { navBus: 900_700 } as const;
/** First and last id of each blocker family. */
export const blockerRanges = [
  [900_700, 900_700],
] as const;
