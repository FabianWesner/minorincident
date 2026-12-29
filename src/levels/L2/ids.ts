/** Ids this level gives its navigation blockers; they are saved, so keep the numbers. tests/engine/mission-id-ranges.test.ts checks overlaps. */
export const blockerIds = { navTruck: 900_201, walls: 900_300 } as const;
/** First and last id of each blocker family. */
export const blockerRanges = [
  [900_201, 900_201],
  [900_300, 900_399],
] as const;
