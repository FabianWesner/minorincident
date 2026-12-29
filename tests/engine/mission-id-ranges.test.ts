import { expect, test } from 'vitest';
import { infectedOnlyWallIds } from '../../src/core/blockerIds';

const modules = import.meta.glob<{ blockerIds?: Record<string, number>; blockerRanges?: readonly (readonly [number, number])[] }>('../../src/levels/L*/ids.ts', { eager: true });

test('blocker ids that can be loaded together never overlap', () => {
  const levels = Object.entries(modules).filter(([, ids]) => ids.blockerRanges);
  expect(levels.length).toBeGreaterThan(5);
  for (const [file, { blockerIds, blockerRanges }] of levels) {
    const ranges = [...blockerRanges!, [infectedOnlyWallIds.first, infectedOnlyWallIds.last] as const].sort((a, b) => a[0] - b[0]);
    for (const [i, [first, last]] of ranges.entries()) {
      expect(last, file).toBeGreaterThanOrEqual(first);
      if (i) expect(first, `${file}: ${first} overlaps the range before it`).toBeGreaterThan(ranges[i - 1][1]);
    }
    expect(blockerRanges!.map(range => range[0]), `${file}: every blocker family declares its range`).toEqual(Object.values(blockerIds!));
  }
});
