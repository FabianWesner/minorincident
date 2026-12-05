/** Defines shared acceptance target fields and document fragments; per-level values live with their QA package. */
import type { RunnerLevel } from '../../sim-runner/levels';
export interface PassiveClocks {
  window: true;
}
export type Tier = 'low' | 'high';
/** Which native policy a target is sampled on: `passive` = threat-audit passive window, `stationary` = acceptance
 * stationary control, `complete` = ordinary competent bot (the threat "skilled" route). */
export type SamplePolicy = 'passive' | 'stationary' | 'complete';

export interface CombatTarget {
  id: string;
  level: RunnerLevel;
  /** Threat observer window key: `step/<objective>` or `phase/<controller phase>`. */
  window: string;
  /** Passive/stationary first real player windup, seconds after the window opens. */
  firstAttackSeconds?: number;
  /** Real player windups per minute (plus follower windups when `includeGroup`). */
  perMinute: number;
  includeGroup: boolean;
  /** Where the passive first-attack clock starts: the window itself, or (L5) when Mia is found, which only the acceptance evaluator measures. */
  passiveClock: keyof PassiveClocks;
  /** Reachable share of living infected, percent. */
  reachPercent?: number;
  tiers: 'both';
  sample: string;
  doc: string[];
}

export const combat = (
  target: Omit<CombatTarget, 'doc' | 'tiers' | 'sample' | 'passiveClock'> & { passiveClock?: CombatTarget['passiveClock'] },
): CombatTarget => ({
  passiveClock: 'window',
  ...target,
  tiers: 'both',
  sample: 'rate needs a ≥ 20 s window (or the phase completed); first attack is clocked from the window start',
  doc: [
    ...(target.reachPercent !== undefined ? [`reachable ≥ ${target.reachPercent} %`] : []),
    ...(target.firstAttackSeconds !== undefined ? [`passive first attack ≤ ${target.firstAttackSeconds} s`] : []),
    target.includeGroup ? `player + group ≥ ${target.perMinute}/min` : `≥ ${target.perMinute}/min`,
  ],
});
export interface ExtraThreatWindow {
  window: string;
  perMinute: number;
  ceiling?: number;
  includeGroup: boolean;
  row: string;
  mode?: 'passive' | 'skilled';
}
/** Deduplicated majority vote for seed-sensitive QA clauses; callers own the measured predicates. */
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
export function seedVoteVerdict(seeds: SeedVote[]): SeedVerdict {
  const unique = seeds.filter((row, i) => seeds.findIndex(other => other.seed === row.seed) === i),
    valid = unique.filter(row => row.valid && row.pass !== null),
    within = valid.filter(row => row.pass).length;
  return { seeds: unique, measured: valid.length, within, pass: valid.length >= 2 ? within >= 2 : undefined };
}
export interface OrderedPrefix {
  prefix: string;
  order: number;
}
export interface TargetPolicy {
  combat: CombatTarget | undefined;
  extra: ExtraThreatWindow[];
  observed: string[];
  docs: { order: number; id: string; fragments: string[] }[];
  roles: { opening: OrderedPrefix[]; reinforcement: OrderedPrefix[] };
}
