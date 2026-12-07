/** Ids this level gives its navigation blockers and gunfire events; they are saved, so keep the numbers. tests/engine/mission-id-ranges.test.ts checks overlaps. */
export const blockerIds = { gates: 900_400, spectacle: 900_450 } as const;
/** First and last id of each blocker family. */
export const blockerRanges = [
  [900_400, 900_449],
  [900_450, 900_450],
] as const;
export const gunfireEventBase = 300_000;
