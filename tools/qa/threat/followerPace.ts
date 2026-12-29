import { followerSampleMinimum, type PhaseReceipt } from '../accept/census';
import { measureFollowerPaceGroup, unobservedPaceFlag, type FollowerPaceCoverage } from '../accept/followerPace';
import { seedVoteVerdict } from '../seedVote';

export const followerPaceSeeds = [1, 2, 3] as const;
export interface FollowerPaceSeed {
  seed: number;
  valid: boolean;
  companions: number[];
  phases: Pick<PhaseReceipt, 'key' | 'followerSpeeds' | 'followerMedian'>[];
  outcome?: string;
  time?: number;
  nativeStateHash?: string;
  error?: string;
}
export interface FollowerPaceRow {
  phase: string;
  id: number;
  measured: number;
  failures: number;
  pass: boolean | undefined;
  seeds: { seed: number; valid: boolean; samples: number; median: number | null; groupMedian: number | null; ratio: number | null }[];
}
export interface FollowerPaceVerdict {
  rows: FollowerPaceRow[];
  pass: boolean | undefined;
  flags: string[];
}

/** Vote per follower AND phase: failures from different followers never combine.
 * At least two seeds must complete and meet the configured walking-sample minimum for that ID.
 * A qualified follower/phase fails only on two or more of seeds 1–3. */
export function followerPaceVerdict(
  seeds: FollowerPaceSeed[],
  options: {
    required?: FollowerPaceCoverage;
    stepsOnly?: boolean;
    humansOnly?: boolean;
    humanGroup?: boolean;
  } = {},
): FollowerPaceVerdict {
  const selected = followerPaceSeeds.map(seed => {
    const matches = seeds.filter(row => row.seed === seed);
    return matches.length === 1 ? matches[0] : { seed, valid: false, companions: [], phases: [] };
  });
  const keys = new Map<string, Set<number>>();
  for (const seed of selected)
    for (const phase of seed.phases) {
      if (options.stepsOnly && !phase.key.startsWith('step/')) continue;
      const ids = keys.get(phase.key) ?? new Set<number>();
      for (const follower of phase.followerSpeeds)
        if (follower.samples >= followerSampleMinimum && !(options.humansOnly && seed.companions.includes(follower.id)))
          ids.add(follower.id);
      if (ids.size) keys.set(phase.key, ids);
    }
  const rows: FollowerPaceRow[] = [];
  for (const [phase, ids] of keys)
    for (const id of ids) {
      const values = selected.map(seed => {
        const group = seed.phases.find(row => row.key === phase);
        const follower = group?.followerSpeeds.find(row => row.id === id);
        const groupMeasurement = measureFollowerPaceGroup(group?.followerSpeeds ?? [], options.humansOnly || options.humanGroup ? seed.companions : []);
        const measuredPace = groupMeasurement.rows.find(row => row.id === id) ?? { ratio: null, pass: undefined };
        const groupMedian = groupMeasurement.groupMedian;
        return {
          seed: seed.seed,
          valid:
            seed.valid &&
            !!follower &&
            follower.samples >= followerSampleMinimum &&
            measuredPace.ratio !== null &&
            Number.isFinite(measuredPace.ratio),
          samples: follower?.samples ?? 0,
          median: follower?.median ?? null,
          groupMedian,
          ...measuredPace,
        };
      });
      const vote = seedVoteVerdict(values.map(row => ({ seed: row.seed, valid: row.valid, pass: row.pass ?? null })), { failuresToFail: 2 });
      rows.push({ phase, id, seeds: values, measured: vote.measured, failures: vote.measured - vote.within, pass: vote.pass });
    }
  const flags = rows.flatMap(row =>
    row.pass === false
      ? [`${row.phase}:SLOW_FOLLOWER:${row.id}`]
      : [],
  );
  const required = options.required,
    companions = new Set(selected.flatMap(seed => seed.companions));
  const observed = rows.filter(row => row.phase === required?.phase && row.pass !== undefined && !companions.has(row.id)).length;
  const unobserved = !!required && observed < required.members;
  // Someone who walks along in only one seed (a resident who dies in the others) cannot be voted on; a passing measurement is enough.
  const settled = (row: FollowerPaceRow) => row.pass === true || (row.measured === 1 && row.failures === 0);
  if (unobserved) flags.push(unobservedPaceFlag(required, observed));
  return {
    rows,
    flags,
    pass: rows.some(row => row.pass === false) ? false : !unobserved && rows.length && rows.some(row => row.pass === true) && rows.every(settled) ? true : undefined,
  };
}
