/** Shared two-of-three vote for seed-sensitive native QA measurements. */
export interface SeedVote {
  seed: number;
  valid: boolean;
  pass: boolean | null;
}
export interface SeedVerdict {
  seeds: SeedVote[];
  measured: number;
  within: number;
  pass: boolean | undefined;
}
export function seedVoteVerdict(seeds: SeedVote[], options: { failuresToFail?: number } = {}): SeedVerdict {
  const unique = seeds.filter((row, i) => seeds.findIndex(other => other.seed === row.seed) === i),
    valid = unique.filter(row => row.valid && row.pass !== null),
    within = valid.filter(row => row.pass).length;
  const failures = valid.length - within;
  return {
    seeds: unique,
    measured: valid.length,
    within,
    pass: valid.length < 2 ? undefined : options.failuresToFail === undefined ? within >= 2 : failures < options.failuresToFail,
  };
}
