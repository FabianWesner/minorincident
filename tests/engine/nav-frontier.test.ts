// NavGrid parks an evicted resident A* frontier incrementally (only the cells changed since it was rehydrated, plus the
// newer cells). The parked frontier must equal a full copy, and interleaved searches must find the same routes as solo ones.
import { expect, test } from 'vitest';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { PathSearch, snapshotPathSearch } from '../../src/sim/nav/SearchState';

const walls = [
  { x: 0, y: 0.7, z: -4, halfX: 0.3, halfY: 1, halfZ: 12 },
  { x: 6, y: 0.7, z: 6, halfX: 8, halfY: 1, halfZ: 0.3 },
  { x: -7, y: 0.7, z: 3, halfX: 0.3, halfY: 1, halfZ: 6 },
];
const grid = () => new NavGrid({ width: 40, depth: 40 }, walls, 0.4);

test('an evicted, rehydrated frontier parks exactly like a full copy and routes like a solo search', () => {
  const nav = grid();
  const cell = (x: number, z: number) => nav.nearestCell(x, z, 0.4);
  const jobs = [
    { s: new PathSearch(), from: cell(-15, -15), to: cell(15, 15), path: [] as number[] },
    { s: new PathSearch(), from: cell(15, -15), to: cell(-15, 15), path: [] as number[] },
    { s: new PathSearch(), from: cell(-15, 15), to: cell(15, -12), path: [] as number[] },
  ];
  const states = jobs.map(() => 'partial' as string);
  for (let round = 0; round < 400 && states.some(state => state === 'partial'); round++)
    jobs.forEach((job, i) => {
      if (states[i] !== 'partial') return;
      // Before another search evicts this one, a full copy of its frontier is the reference.
      states[i] = nav.search(job.s, job.from, job.to, 7, job.path);
      if (states[i] !== 'partial') return;
      const full = snapshotPathSearch(nav.checkpointSearch(job.s));
      const other = jobs[(i + 1) % jobs.length]!;
      nav.path(other.from, other.to, [], 1); // evicts the resident: incremental park
      expect(snapshotPathSearch(job.s)).toEqual(full);
    });
  expect(states).toEqual(['found', 'found', 'found']);
  for (const job of jobs) {
    const solo = grid(),
      s = new PathSearch(),
      path: number[] = [];
    let state = 'partial';
    while (state === 'partial') state = solo.search(s, job.from, job.to, 7, path);
    expect(job.path).toEqual(path);
  }
});
