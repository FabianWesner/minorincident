import { isLevelId, nextLevelOf } from '../../src/sim/level/levelRegistry';
import { describe, expect, it } from 'vitest';
import { levelIds, nextLevel, isAfter, isAtOrAfter, type LevelId } from '../../src/sim/level/level';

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

  it('compares ids in campaign order, including the final level', () => {
    expect(isAfter('L10', 'L9')).toBe(true);
    expect(isAfter('L9', 'L10')).toBe(false);
    expect(isAfter('L1', 'L1')).toBe(false);
    expect(isAtOrAfter('L1', 'L1')).toBe(true);
    expect(isAtOrAfter('L2', 'L1')).toBe(true);
    expect(isAtOrAfter('L1', 'L2')).toBe(false);
  });

  it('has no next level for ids that are not levels', () => {
    for (const id of ['mission-sandbox', 'L0', 'L11', '', 'l2']) {
      expect(isLevelId(id) ? nextLevel(id) : undefined).toBeUndefined();
      expect(nextLevelOf(id)).toBeUndefined();
    }
    expect(nextLevelOf('L9')).toBe('L10');
    expect(nextLevelOf('L10')).toBeUndefined();
  });
});
