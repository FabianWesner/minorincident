/** Ids this level gives its navigation blockers and gunfire events; they are saved, so keep the numbers. tests/engine/mission-id-ranges.test.ts checks overlaps. */
export const blockerIds = { spectacle: 900_450, navConvoy: 900_500, navGate: 900_520 } as const;
/** First and last id of each blocker family. */
export const blockerRanges = [
  [900_450, 900_450],
  [900_500, 900_519],
  [900_520, 900_599],
] as const;
export const gunfireEventBase = 400_000;
