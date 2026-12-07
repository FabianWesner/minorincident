/** Ids this level gives its navigation blockers and gunfire events; they are saved, so keep the numbers. tests/engine/mission-id-ranges.test.ts checks overlaps. */
export const blockerIds = { exit: 900_600 } as const;
/** First and last id of each blocker family. */
export const blockerRanges = [
  [900_600, 900_600],
] as const;
export const gunfireEventBase = 500_000;
