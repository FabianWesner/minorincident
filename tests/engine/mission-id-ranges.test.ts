import { describe, expect, it } from 'vitest';
import { levelBlockerRanges, levelGunfireBases, sharedBlockerRanges } from '../../src/sim/missions/idRanges';

describe('mission id allocations', () => {
  it('keeps blocker ranges disjoint for each level loaded with shared infected walls', () => {
    for (const [level, ranges] of Object.entries(levelBlockerRanges)) {
      const sorted = [...ranges, ...sharedBlockerRanges].sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < sorted.length; i++)
        expect(sorted[i - 1][1], `${level}: ${sorted[i - 1]} overlaps ${sorted[i]}`).toBeLessThan(sorted[i][0]);
    }
  });

  it('keeps concurrently emitted gunfire streams on distinct bases within a level', () => {
    for (const [level, bases] of Object.entries(levelGunfireBases))
      expect(new Set(bases).size, `${level} repeats a gunfire base`).toBe(bases.length);
  });
});
