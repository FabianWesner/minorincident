import { expect, test } from 'vitest';
import { followerPaces, measureFollowerPaceGroup, type PaceSample } from '../../tools/qa/accept/followerPace';

const walk = (from: number, to: number, speed: (tick: number) => number): PaceSample[] =>
  Array.from({ length: to - from }, (_, i) => ({ tick: from + i, speed: speed(from + i) }));
const ratios = (late: (tick: number) => number) => {
  // Two people walk an open street at 4 m/s and, from tick 60, a crowded one at 3 m/s; the third joins for the crowded one.
  const group = (tick: number) => (tick < 60 ? 4 : 3),
    followers = new Map([
      [1, walk(0, 100, group)],
      [2, walk(0, 100, group)],
      [3, walk(60, 100, late)],
      [9, walk(0, 100, () => 8)],
    ]);
  return new Map(measureFollowerPaceGroup(followerPaces(followers, id => id === 9), [9]).rows.map(row => [row.id, row]));
};

test('follower pace compares someone found late with the group on the stretch they walk together', () => {
  expect(ratios(() => 3).get(3)).toMatchObject({ ratio: 1, pass: true });
  expect(ratios(() => 2.7).get(3)).toMatchObject({ pass: false });
  expect(ratios(() => 3).get(1)!.pass).toBe(true);
});
