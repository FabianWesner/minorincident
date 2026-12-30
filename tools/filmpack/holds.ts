import { handholds, planRise, type Holds } from '../filmmotion/core/down';
import type { Skeleton } from '../filmmotion/core/skeleton';
import { World } from '../filmmotion/core/world';

// Only the fixed level-ground rehearsal. During play planRise still fits the actual ground.
export type Prepared = { version: string; digest: string; holds: Holds };
export function rehearseRise(s: Skeleton, holds?: Holds) {
  if (holds?.length) handholds(s, holds);
  else planRise(s, new World(), [0, 0.12, 0], [0, 0.12, 0.3], [0, 1, 0], 1.4, 1, 0);
}
export function matching(data: Prepared | undefined, digest: string, version: string) {
  if (data?.digest !== digest || data.version !== version || !Array.isArray(data.holds)) return;
  if (
    data.holds.every(
      row =>
        Array.isArray(row) &&
        typeof row[0] === 'string' &&
        Array.isArray(row[1]?.spot) &&
        row[1].spot.length === 2 &&
        [...row[1].spot, row[1].a, row[1].b, row[1].least].every(Number.isFinite),
    )
  )
    return data.holds;
}
