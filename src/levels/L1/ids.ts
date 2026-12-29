/** Ids this level gives its navigation blockers; they are saved, so keep the numbers. tests/engine/mission-id-ranges.test.ts checks overlaps. */
export const blockerIds = { fireShutter: 900_001 } as const;
/** First and last id of each blocker family. */
export const blockerRanges = [
  [900_001, 900_001],
] as const;
