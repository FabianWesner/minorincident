import { describe, expect, it } from 'vitest';
import { levelIds, levelNumber, nextLevel } from '../../src/sim/missions/level';

describe('campaign level order (the one "next level" rule)', () => {
  it('continues with the following level after every level but the last, also after L6-L9', () => {
    for (const [i, id] of levelIds.entries()) expect(nextLevel(id)).toBe(levelIds[i + 1]);
    // Round-3 review R3-5: the non-campaign progression screen capped the next level at L6.
    expect(nextLevel('L6')).toBe('L7');
    expect(nextLevel('L9')).toBe('L10');
    expect(nextLevel('L10')).toBeUndefined();
  });

  it('has no next level for ids that are not levels', () => {
    for (const id of ['mission-sandbox', 'L0', 'L11', '', 'l2']) expect(nextLevel(id)).toBeUndefined();
  });

  it('numbers levels by campaign position', () => {
    expect(levelIds.map(levelNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});
