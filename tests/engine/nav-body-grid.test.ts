import { expect, test } from 'vitest';
import { NavGrid, type Wall } from '../../src/sim/nav/NavGrid';

function history(grid: NavGrid) {
  const cells: number[][] = [];
  grid.changedCellsSince(0, row => cells.push([...row]));
  return cells;
}

test('repeated body grids match fresh maps, paths and blocker revisions', () => {
  const wall: Wall = { x: 1, y: 1, z: 2, halfX: 2, halfY: 1, halfZ: 1 };
  const nav = new NavGrid({ width: 30, depth: 24 }, [wall], 0.65, { x: 0, z: 0 }, (x, z) => x + z < 12);
  for (let i = 0; i < 32; i++) {
    nav.setBlocker(i % 7, { ...wall, x: (i * 3) % 17 - 8, z: i % 9 - 5 }, i % 5 !== 0);
    if (i === 17) {
      wall.z = -3;
      nav.rebake();
    }
    if (i === 22) nav.recenter({ x: 1, z: 1 });
    if (i === 25) nav.mask = x => x > -10;
    const r = i % 2 ? 0.7 : 0.4;
    const a = nav.withClearance(r), b = nav.bodyGrid(r);
    expect(b.revision).toBe(a.revision);
    expect(b.blocked).toEqual(a.blocked);
    expect(history(b)).toEqual(history(a));
    const before: number[] = [], after: number[] = [];
    const start = a.cell(-7, -6), end = a.cell(7, 4);
    expect(b.path(start, end, after, 2000)).toEqual(a.path(start, end, before, 2000));
    expect(after).toEqual(before);
    expect(b.expansions).toBe(a.expansions);
    b.setBlocker(99, { ...wall, x: -6 }, true);
  }
});
