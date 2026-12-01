/**
 * Acceptance targets: the single source of the numeric floors and ceilings that the acceptance evaluator
 * (tools/qa/accept/evaluate.ts), the threat view (tools/qa/threat-audit.ts, threat/report.ts, threat/criteria.ts,
 * threat/phases.ts) check. Each record names its row in docs/qa/level-acceptance.md, the observed window, the metric,
 * floor/ceiling, the tier rule and the sample rule; `doc` lists the exact fragments the row text must contain, built
 * from the same numbers (checked by tools/qa/acceptance/check-doc.ts). Counts and arsenals that the game authors in
 * src/data are read from there, never copied here.
 */
import type { RunnerLevel } from '../../sim-runner/levels';
import { levelStartWeapons } from '../../../src/data/levelStartWeapons';
import { runOutRule } from '../../../src/sim/missions/Respawn';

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
  passiveClock: 'window' | 'l5-mia';
  /** Reachable share of living infected, percent. */
  reachPercent?: number;
  tiers: 'both';
  sample: string;
  doc: string[];
}

const combat = (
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

/** One combat row per level (the level's main threat window). L9 is a driving level without one. */
export const combatTargets: Partial<Record<RunnerLevel, CombatTarget>> = {
  L1: combat({
    id: 'L1-08',
    level: 'L1',
    window: 'phase/spread',
    firstAttackSeconds: 20,
    perMinute: 3,
    includeGroup: false,
    reachPercent: 90,
  }),
  // The combat clock begins when the doors open, not when the crew arrives.
  L2: combat({
    id: 'L2-07',
    level: 'L2',
    window: 'phase/collapse',
    firstAttackSeconds: 15,
    perMinute: 4,
    includeGroup: false,
    reachPercent: 90,
  }),
  L3: combat({
    id: 'L3-03',
    level: 'L3',
    window: 'step/defend',
    firstAttackSeconds: 10,
    perMinute: 4,
    includeGroup: false,
    reachPercent: 90,
  }),
  L4: combat({
    id: 'L4-07',
    level: 'L4',
    window: 'step/hold',
    firstAttackSeconds: 10,
    perMinute: 6,
    includeGroup: false,
    reachPercent: 90,
  }),
  // PO 2026-11-28: L5's passive clock starts when Mia (l5.firstRescue.route[0]) is found.
  L5: combat({
    id: 'L5-05',
    level: 'L5',
    window: 'step/look',
    passiveClock: 'l5-mia',
    firstAttackSeconds: 20,
    perMinute: 3,
    includeGroup: true,
    reachPercent: 90,
  }),
  L6: combat({
    id: 'L6-05',
    level: 'L6',
    window: 'step/stop',
    firstAttackSeconds: 15,
    perMinute: 4,
    includeGroup: false,
    reachPercent: 95,
  }),
  L7: combat({
    id: 'L7-05',
    level: 'L7',
    window: 'step/corridor',
    firstAttackSeconds: 10,
    perMinute: 6,
    includeGroup: true,
    reachPercent: 90,
  }),
  // Doc: "escape (breach)", first attack "after the breach": the window is the controller's breached phase.
  L8: combat({
    id: 'L8-06',
    level: 'L8',
    window: 'phase/breached',
    firstAttackSeconds: 20,
    perMinute: 4,
    includeGroup: true,
    reachPercent: 90,
  }),
  L10: combat({ id: 'L10-11', level: 'L10', window: 'step/hold', perMinute: 8, includeGroup: false, reachPercent: 90 }),
};

/** Extra passive windows the threat view watches besides the combat rows (not separate doc rows). */
export const extraThreatWindows: Partial<Record<RunnerLevel, { window: string; perMinute: number; includeGroup: boolean; row: string }[]>> =
  {
    // L6 retreat rail pressure: passive player + follower windups (threat-audit floor; L6-07's doc numbers are the skilled ones below).
    L6: [{ window: 'step/retreat', perMinute: 4, includeGroup: true, row: 'L6-07' }],
  };

/** Threat windows without a floor of their own (observed and flagged by the threat observer only). */
export const threatOnlyWindows: Partial<Record<RunnerLevel, string[]>> = { L2: ['phase/escape'], L6: ['phase/retreat'] };

/** Competent-route (skilled) floors and bands. */
export const skilledTargets = {
  l2Bridge: { id: 'L2-12', window: 'step/bridge', perMinute: { min: 2, max: 30 }, doc: ['≥ 2/min, ≤ 30/min'] },
  l5Look: { id: 'L5-05', window: 'step/look', perMinute: 3 },
  l3Checkpoint: {
    id: 'L3-11',
    perMinute: { min: 3, max: 40 },
    seeds: { of: 3, pass: 2 },
    doc: ['≥ 3/min, ≤ 40/min', '2 of 3 valid seeds'],
  },
  l6Retreat: {
    id: 'L6-07',
    window: 'step/retreat',
    firstAttackSeconds: 75,
    playerPerMinute: 1.5,
    followerPerMinute: 5,
    damageHp: 30,
    concurrentCap: { high: 33, low: 66 } as Record<Tier, number>,
    doc: ['≥ 1.5/min, first ≤ 75 s', 'followers **≥ 5/min**', '≥ 30 HP', '≤ 33 high / 66 low'],
  },
} as const;

/** Kiting probe (on-foot retreat/circle policy) applied to every level with an on-foot sample. */
export const kitingTargets = { attacksPerMinute: 2, landedHitsPerMinute: 2, circlesMovingShare: 0.95 } as const;

export const l3Targets = {
  id: 'L3-02',
  streamSeconds: 18,
  visibleShareWithinTwoSeconds: 0.25,
  doc: ['streamed over 18 s', 'a quarter on screen within 2 s'],
} as const;

export const l4HoldTargets = {
  edges: { id: 'L4-05', min: 3, separationDeg: 60, maxGroup: 5, doc: ['≥ 3 street edges ≥ 60° apart', 'groups of 2–5'] },
  breach: {
    id: 'L4-06',
    levelSeconds: { min: 30, max: 60 },
    aliveAtBreach: 27,
    plazaAliveAfter45: 18,
    doc: ['~45 s (level clock, ±15 s)', '≥ 27 alive', '≥ 18 from +45 s'],
  },
} as const;

export const globalTargets = {
  infectedPeak: { id: 'G-05', high: 200, low: 100, doc: ['infected ≤ 200 / 100'] },
  pickupReach: { id: 'G-10', groundM: 1.5, shelfM: 2.2, doc: ['≤ 1.5 m ground, ≤ 2.2 m shelf'] },
  followerPace: { id: 'G-13', ratio: 0.95, minSamples: 10, waitingPercent: 10, doc: ['≥ 0.95× the group median', '≤ 10 % of escort time'] },
  runOut: { id: 'G-20', ticks: runOutRule.seconds * 60, doc: [`runs ${runOutRule.seconds} s more`] },
  cohort: { id: 'G-22', minMembers: 3, firstAttackSeconds: 20, doc: ['first attack ≤ 20 s after the announcement'] },
} as const;

/** G-16: the exact opening arsenal per level, read from the authored racks. */
export function startArsenal(level: RunnerLevel): string[] {
  const racks = levelStartWeapons[Number(level.slice(1)) as keyof typeof levelStartWeapons];
  return [...racks.LEFT, ...racks.RIGHT];
}

/**
 * Wave roles for G-22. `opening` cohorts open a threat phase and carry the 20 s first-windup clock on the passive policy;
 * `reinforcement` cohorts keep only their admission count. Keys are the threat observer's wave keys (tools/qa/threat/waves.ts);
 * the per-level prefixes name authored wave ids from src/data.
 */
export const waveRoles: { opening: readonly string[]; reinforcement: readonly string[] } = {
  opening: ['market-ambush', 'station-0', 'war-0@', 'l6.breach1', 'l6.breach2', 'tunnel-breach', 'dispersal-assault'],
  reinforcement: ['station-1', 'station-2', 'breach-', 'tunnel-reinforcement', 'hatch-reopen-'],
};
export const waveRole = (key: string): 'opening' | 'reinforcement' | null =>
  waveRoles.opening.some(prefix => key.startsWith(prefix))
    ? 'opening'
    : waveRoles.reinforcement.some(prefix => key.startsWith(prefix))
      ? 'reinforcement'
      : null;

/** Every target record with its doc fragments, for the doc check. */
export function docFragments(): { id: string; fragments: string[] }[] {
  return [
    ...Object.values(combatTargets).map(target => ({ id: target!.id, fragments: target!.doc })),
    { id: skilledTargets.l2Bridge.id, fragments: [...skilledTargets.l2Bridge.doc] },
    { id: skilledTargets.l3Checkpoint.id, fragments: [...skilledTargets.l3Checkpoint.doc] },
    { id: skilledTargets.l6Retreat.id, fragments: [...skilledTargets.l6Retreat.doc] },
    { id: l3Targets.id, fragments: [...l3Targets.doc] },
    { id: l4HoldTargets.edges.id, fragments: [...l4HoldTargets.edges.doc] },
    { id: l4HoldTargets.breach.id, fragments: [...l4HoldTargets.breach.doc] },
    ...Object.values(globalTargets).map(target => ({ id: target.id, fragments: [...target.doc] })),
  ];
}
