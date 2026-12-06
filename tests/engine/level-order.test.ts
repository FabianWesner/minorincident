import { isLevelId, nextLevelOf } from '../../src/sim/level/levelRegistry';
import { describe, expect, it } from 'vitest';
import { levelIds, levelNumber, nextLevel, type LevelId } from '../../src/sim/level/level';

describe('campaign level order (the one "next level" rule)', () => {
  it('continues with the following level after every level but the last, also after L6-L9', () => {
    let previous: LevelId | undefined;
    for (const id of levelIds) {
      if (previous) expect(nextLevel(previous)).toBe(id);
      previous = id;
    }
    // Round-3 review R3-5: the non-campaign progression screen capped the next level at L6.
    expect(nextLevel('L6')).toBe('L7');
    expect(nextLevel('L9')).toBe('L10');
    expect(nextLevel('L10')).toBeUndefined();
  });

  it('has no next level for ids that are not levels', () => {
    for (const id of ['mission-sandbox', 'L0', 'L11', '', 'l2']) {
      expect(isLevelId(id) ? nextLevel(id) : undefined).toBeUndefined();
      expect(nextLevelOf(id)).toBeUndefined();
    }
    expect(nextLevelOf('L9')).toBe('L10');
    expect(nextLevelOf('L10')).toBeUndefined();
  });

  it('numbers levels by campaign position', () => {
    expect(levelIds.map(levelNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});
