import { globalTargets } from '../acceptance/targets';
import { median } from './statistics';

/** The shared G-13 measurement and verdict for one follower against its phase group. */
export function measureFollowerPace(followerMedian: number, groupMedian: number | null): { ratio: number | null; pass: boolean | undefined } {
  const ratio = groupMedian !== null && groupMedian > 0 ? followerMedian / groupMedian : null;
  return { ratio, pass: ratio === null ? undefined : ratio >= globalTargets.followerPace.ratio };
}

/** One walking sample of a follower (m/s). */
export interface PaceSample {
  tick: number;
  speed: number;
}
export interface FollowerSpeed {
  id: number;
  samples: number;
  median: number;
  /** Median pace of the human group between this follower's first and last sample: someone found late is compared with the
   * stretch walked together, not with streets the others walked before. */
  groupMedian?: number | null;
}
export function followerPaces(followers: ReadonlyMap<number, readonly PaceSample[]>, companion: (id: number) => boolean): FollowerSpeed[] {
  const pace = (samples: readonly PaceSample[]) => median(samples.map(sample => sample.speed)),
    people = [...followers].filter(([id]) => !companion(id)).map(([, samples]) => samples);
  return [...followers].map(([id, samples]) => {
    const from = samples[0].tick,
      to = samples.at(-1)!.tick,
      together = people
        .map(other => other.filter(sample => sample.tick >= from && sample.tick <= to))
        .filter(other => other.length >= globalTargets.followerPace.minSamples);
    return { id, samples: samples.length, median: pace(samples)!, groupMedian: median(together.map(other => pace(other)!)) };
  });
}

/** Shared G-13 phase measurement. The corgi is evaluated but never enters the human group median. */
export function measureFollowerPaceGroup(
  followers: readonly FollowerSpeed[],
  companionIds: readonly number[] = [],
): { groupMedian: number | null; rows: { id: number; samples: number; median: number; ratio: number | null; pass: boolean | undefined }[] } {
  const qualified = followers.filter(follower => follower.samples >= globalTargets.followerPace.minSamples);
  const groupMedian = median(qualified.filter(follower => !companionIds.includes(follower.id)).map(follower => follower.median));
  return {
    groupMedian,
    rows: qualified.map(follower => ({ ...follower, ...measureFollowerPace(follower.median, follower.groupMedian ?? groupMedian) })),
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
