import { globalTargets } from '../acceptance/targets';
import { median } from './statistics';

/** The shared G-13 measurement and verdict for one follower against its phase group. */
export function measureFollowerPace(followerMedian: number, groupMedian: number | null): { ratio: number | null; pass: boolean | undefined } {
  const ratio = groupMedian !== null && groupMedian > 0 ? followerMedian / groupMedian : null;
  return { ratio, pass: ratio === null ? undefined : ratio >= globalTargets.followerPace.ratio };
}

/** Shared G-13 phase measurement. The corgi is evaluated but never enters the human group median. */
export function measureFollowerPaceGroup(
  followers: readonly { id: number; samples: number; median: number }[],
  companionIds: readonly number[] = [],
): { groupMedian: number | null; rows: { id: number; samples: number; median: number; ratio: number | null; pass: boolean | undefined }[] } {
  const qualified = followers.filter(follower => follower.samples >= globalTargets.followerPace.minSamples);
  const groupMedian = median(qualified.filter(follower => !companionIds.includes(follower.id)).map(follower => follower.median));
  return {
    groupMedian,
    rows: qualified.map(follower => ({ ...follower, ...measureFollowerPace(follower.median, groupMedian) })),
  };
}

/** How many human followers must have a measured pace in a phase. A count, because entity ids move with every spawn change. */
export interface FollowerPaceCoverage {
  phase: string;
  members: number;
}
export const unobservedPaceFlag = (coverage: FollowerPaceCoverage, observed: number) =>
  `${coverage.phase}:FOLLOWER_PACE_UNOBSERVED:${observed}/${coverage.members}`;

/** Shared G-13 wait-share value and verdict. */
export function measureFollowerWait(
  escortTicks: number,
  stationaryFarTicks: number,
): { share: number | null; percent: number | null; pass: boolean | undefined } {
  if (!escortTicks) return { share: null, percent: null, pass: undefined };
  const share = stationaryFarTicks / escortTicks;
  return { share, percent: share * 100, pass: share <= globalTargets.followerPace.waitingShare };
}
