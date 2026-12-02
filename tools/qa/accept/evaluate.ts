import type { NativeReceipt } from './probe';
import { l3SeedVerdict } from '../acceptance/levels/L3/seedVote';
import { l5 } from '../../../src/levels/L5/data';
import { median, type PhaseReceipt } from './census';
import { followerPaceVerdict } from '../threat/followerPace';
import { combatTargets, globalTargets, startArsenal, waveRole } from '../acceptance/targets';
import type { RunnerLevel } from '../../sim-runner/levels';
import { levelRows } from '../acceptance/levels/registry';

export type Verdict = 'PASS' | 'FAIL' | 'NOT CHECKED';
type Observation = NonNullable<NativeReceipt['observation']>;
type Snapshot = NonNullable<Observation['final']>;
/** What evaluate.ts lends a level's row module (tools/qa/acceptance/levels/LN/rows.ts): the receipt, the clause writers and
 *  the shared reads of the observation. */
export interface RowContext {
  readonly receipt: NativeReceipt;
  /** Adds one clause; `pass` undefined = NOT CHECKED. */
  add(id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath?: string): void;
  /** Adds a range clause (`min ≤ value ≤ max`); a missing value is NOT CHECKED. */
  number(id: string, clause: string, value: number | null | undefined, min: number, max: number): void;
  readonly observation: Observation & { initial: NonNullable<Observation['initial']>; final: Snapshot };
  readonly threat: NativeReceipt['threat'];
  readonly initial: NonNullable<Observation['initial']>;
  readonly final: Snapshot;
  readonly state: Snapshot['mission'];
  /** The complete (skilled) policy, else the stationary one. */
  readonly competent: boolean;
  phase(key: string): PhaseReceipt | undefined;
  /** Firearms in the opening racks (fists and kick excluded). */
  readonly offered: readonly string[];
  /** The level's combat target (undefined for L9). */
  readonly attack: (typeof combatTargets)[RunnerLevel];
  /** Pickups collected by the courier or in reach of it. */
  readonly distances: Observation['pickups'];
}
export interface Clause {
  id: string;
  clause: string;
  tier: string;
  policy: string;
  status: Verdict;
  level?: string;
  value: unknown;
  target: string;
  receipt: string;
}

/** Each clause states its limited scope. Passing a subset never closes a compound source row. */
export function evaluate(receipt: NativeReceipt, path: string): Clause[] {
  const base = evaluateSeed(receipt, path);
  if (receipt.level !== 'L5' || !receipt.seedReceipts?.length) return base;
  // PO 2026-11-29 ("Yes, 2-of-3 seeds"): the L5 combat, route-density, follower-formation and rescue clauses keep their unchanged
  // targets and pass when 2 of 3 valid seeds (1 = this receipt, 2 and 3 = seedReceipts) meet them. A seed is valid when the clause was measured.
  const extras = receipt.seedReceipts.map(extra => ({
    seed: extra.seed,
    checks: evaluateSeed({ ...extra, seedReceipts: undefined }, path),
  }));
  const voted = (check: Clause) =>
    check.id === 'L5-05' ||
    check.id === 'L5-09' ||
    (check.id === 'L5-08' && /^(non-combat follower share|calm straight-walk)/.test(check.clause));
  return base.map(check => {
    if (!voted(check)) return check;
    const rows = [
      { seed: receipt.seed, check },
      ...extras.map(extra => ({
        seed: extra.seed,
        check: extra.checks.find(other => other.id === check.id && other.clause === check.clause),
      })),
    ];
    const vote = l3SeedVerdict(
      rows.map(row => ({
        seed: row.seed,
        valid: !!row.check && row.check.status !== 'NOT CHECKED',
        pass: !row.check || row.check.status === 'NOT CHECKED' ? null : row.check.status === 'PASS',
      })),
    );
    return {
      ...check,
      status: vote.pass === undefined ? 'NOT CHECKED' : vote.pass ? 'PASS' : 'FAIL',
      value: {
        vote: `${vote.within}/${vote.measured}`,
        seeds: rows.map(row => ({ seed: row.seed, status: row.check?.status ?? 'NOT CHECKED', value: row.check?.value ?? null })),
      },
      target: `${check.target}; 3 seeds, 2 of 3 valid seeds pass (PO 2026-11-29)`,
    } as Clause;
  });
}
function evaluateSeed(receipt: NativeReceipt, path: string): Clause[] {
  const checks: Clause[] = [];
  const add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath = path) => {
    checks.push({
      id,
      clause,
      level: receipt.level,
      tier: receipt.tier,
      policy: receipt.policy,
      status: pass === undefined ? 'NOT CHECKED' : pass ? 'PASS' : 'FAIL',
      value,
      target,
      receipt: evidencePath,
    });
  };
  const number = (id: string, clause: string, value: number | null | undefined, min: number, max: number) =>
    add(id, clause, value ?? null, `${min} ≤ value ≤ ${max}`, value == null ? undefined : value >= min && value <= max);
  const observation = receipt.observation,
    threat = receipt.threat;
  if (!observation?.initial || !observation.final || receipt.error) {
    add(
      'G-25',
      'native probe execution (not browser console coverage)',
      receipt.error ?? receipt.run?.outcome ?? 'missing observation',
      'complete probe receipt',
      undefined,
    );
    return checks;
  }
  const { initial, final } = observation,
    state = final.mission,
    competent = receipt.policy === 'complete';
  const phase = (key: string): PhaseReceipt | undefined => threat?.phases.find(p => p.key === key);

  // Globals are evaluated first for every selected level. Rendering/timing clauses remain explicitly open.
  number(
    'G-05',
    'native concurrent infected peak (no frame/performance measurement)',
    observation.peakAlive,
    0,
    globalTargets.infectedPeak.max,
  );
  const moving = observation.markers.filter(marker => marker.maxDisplacement > 0.01);
  // l6-next is reused for discrete gate destinations; cure-mega changes from console to boss;
  // l8-route follows the guide/next gate (s56-l8path PO 11-08, r31-nadia); crash-approach names the next
  // driving stage (r39/r42-l9pin); l4-cellar-door walks the authored escape corners (s147-l4escape).
  // A maximum span alone cannot distinguish these designed handoffs from forbidden steering.
  const handoff = ['l6-next', 'cure-mega', 'l8-route', 'crash-approach', 'l4-cellar-door'];
  const unknownHandoffs = moving.some(marker => handoff.includes(marker.id));
  add(
    'G-08',
    'fixed anchor positions during the observed native route',
    { anchors: observation.markers, changes: observation.markerChanges },
    'fixed action points; reused gate/boss anchors require a position trajectory',
    observation.markers.length
      ? moving.some(marker => !handoff.includes(marker.id))
        ? false
        : unknownHandoffs
          ? undefined
          : true
      : undefined,
  );
  const reach = globalTargets.pickupReach;
  const distances = observation.pickups.filter(
    pickup =>
      pickup.distance !== null &&
      (pickup.collector === 1 || (pickup.collector === null && pickup.distance <= (pickup.shelf ? reach.shelfM : reach.groundM))),
  );
  add(
    'G-10',
    'observed approach collection distances; E-free causality needs an input fixture',
    distances,
    `ground ≤${reach.groundM} m; shelf ≤${reach.shelfM} m`,
    distances.length
      ? distances.every(pickup => pickup.distance !== null && pickup.distance <= (pickup.shelf ? reach.shelfM : reach.groundM) + 1e-6)
      : undefined,
  );
  const duplicateEntities = observation.duplicatePickups.filter(id => id > 0); // id0 is a mission-grant sentinel, not a respawned pickup.
  add(
    'G-11',
    'duplicate pickup transactions since the last restore',
    duplicateEntities,
    'zero positive entity-ID duplicates on the same timeline',
    duplicateEntities.length === 0,
  );
  if (competent) {
    const paces = (threat?.phases ?? [])
      .filter(row => row.key.startsWith('step/'))
      .flatMap(row => {
        const humans = row.followerSpeeds.filter(
          follower => follower.samples >= globalTargets.followerPace.minSamples && !observation.corgi.ids.includes(follower.id),
        );
        const groupMedian = median(humans.map(follower => follower.median));
        return humans.map(follower => ({
          phase: row.key,
          id: follower.id,
          samples: follower.samples,
          median: follower.median,
          groupMedian,
          ratio: groupMedian ? follower.median / groupMedian : null,
        }));
      });
    const multiSeed = receipt.level === 'L5' || receipt.level === 'L7';
    const paceVerdict = multiSeed ? followerPaceVerdict(receipt.followerPaceSeeds ?? [], { stepsOnly: true, humansOnly: true }) : null;
    const paceValues = multiSeed ? paceVerdict : paces;
    const pacePass = multiSeed
      ? paceVerdict?.pass
      : paces.length
        ? paces.every(pace => pace.ratio !== null && pace.ratio >= globalTargets.followerPace.ratio)
        : undefined;
    add(
      'G-13',
      'each observed follower median versus its phase group median',
      paceValues,
      `every ratio ≥${globalTargets.followerPace.ratio}; ≥${globalTargets.followerPace.minSamples} walking samples/follower`,
      pacePass,
    );
    const escortRow = { L5: 'L5-08', L6: 'L6-08', L7: 'L7-09' }[receipt.level as 'L5' | 'L6' | 'L7'];
    if (escortRow)
      add(
        escortRow,
        'observed human follower pace versus phase group median',
        paceValues,
        `every ratio≥${globalTargets.followerPace.ratio}; bar pixels and absolute formation remain open`,
        pacePass,
      );
    const wait = threat?.followerWait;
    add(
      'G-13',
      'stationary far-follower time upper bound',
      wait ?? null,
      `actual waiting ≤${globalTargets.followerPace.waitingPercent}%; a bound above ${globalTargets.followerPace.waitingPercent}% is inconclusive`,
      wait?.upperBoundPercent != null && wait.upperBoundPercent <= globalTargets.followerPace.waitingPercent ? true : undefined,
    );
  }
  // PO 2026-11-19 s190: every level has an exact authored opening arsenal; L8 is observed after the gate takes only the rocket.
  const offered = [...new Set([...(initial.racks?.LEFT ?? []), ...(initial.racks?.RIGHT ?? [])])].filter(
    id => id.startsWith('weapon.') && !['weapon.fists', 'weapon.kick'].includes(id),
  );
  const expected = startArsenal(receipt.level as RunnerLevel);
  add(
    'G-16',
    'weapons offered in the ordinary initial racks',
    offered,
    `exact authored set (the level package's campaign.startRack): ${JSON.stringify(expected)}`,
    offered.length === expected.length && expected.every(id => offered.includes(id)),
  );
  add(
    'G-19',
    'corgi health and real infected attack targets',
    observation.corgi,
    'health fraction=1; zero target windups and damaging hits',
    observation.corgi.samples
      ? observation.corgi.minimumHealthFraction === 1 && observation.corgi.targeted === 0 && observation.corgi.hit === 0
      : undefined,
  );
  const runOut = observation.runOut;
  add(
    'G-20',
    'engaged run-out duration and invulnerability',
    runOut,
    `${globalTargets.runOut.ticks} ticks ±1; invulnerability through deadline`,
    runOut
      ? Math.abs(runOut.until - runOut.tick - globalTargets.runOut.ticks) <= 1 && runOut.minimumInvulnerableUntil >= runOut.until
      : undefined,
  );
  // Measure announced cohorts on both the ordinary moving route and the
  // stationary control. The moving-route receipts exposed late/no attacks on
  // waves which the stationary-only G-22 check could not see.
  // s166-failA scope fix: the criterion's contract is per threat PHASE. The 20 s
  // player-windup clock is defined on the passive policy (level-acceptance threat
  // metrics) and applies to the cohorts that OPEN a threat phase; reinforcement
  // cohorts inside an ongoing melee (the L3 squad intercepts by design, PO 2026-11-07;
  // L4 breach infected engage the soldiers/civilians at the hatch, G-18) keep their
  // admission count, while phase pressure itself stays asserted by each level's
  // phase first-attack clause. L6 maintenance entries are authored two-member route
  // admissions (waves.ts l6EntryFlags), not attack cohorts, and are not G-22 clauses.
  const cohort = globalTargets.cohort;
  for (const wave of threat?.waves ?? []) {
    const role = waveRole(wave.key),
      opening = role === 'opening';
    if (!role) continue;
    if (!opening && !wave.flags.length && !wave.spawned) continue;
    const countPass = wave.spawned >= cohort.minMembers ? true : wave.spawned > 0 ? false : undefined;
    add(
      'G-22',
      `announcement cohort ${wave.key}`,
      { seconds: wave.observedSeconds, spawned: wave.spawned, firstAttackSeconds: wave.firstAttackSeconds, flags: wave.flags },
      `≥${cohort.minMembers} admitted cohort members; real player windup within${cohort.firstAttackSeconds} s`,
      opening && !competent
        ? wave.firstAttackSeconds !== null
          ? wave.spawned >= cohort.minMembers && wave.firstAttackSeconds <= cohort.firstAttackSeconds
          : wave.observedSeconds >= cohort.firstAttackSeconds
            ? false
            : undefined
        : countPass,
    );
  }

  const attack = combatTargets[receipt.level as RunnerLevel],
    combat = attack && phase(attack.window);
  if (attack && combat) {
    // L2's native doors objective ends before the ambush has a full contact window.
    // Do not mistake the pre-opening objective duration for a passive attack clock.
    // PO 2026-11-28 ("Keep quiet zone"): L5's passive combat clock starts when Mia is found. A stationary courier
    // that never finds her has no measured L5 combat window, so its hard-rule and rate clauses stay unmeasured.
    const l5Unclocked =
      receipt.level === 'L5' &&
      !competent &&
      !state.l5?.survivors.some(survivor => survivor.key === l5.firstRescue.route[0] && survivor.status !== 'hidden');
    add(
      attack.id,
      'combat hard rule on actual player windups',
      {
        seconds: combat.seconds,
        playerWindups: combat.attacks,
        groupWindups: combat.groupAttacks,
        attacksPerMinute: combat.attacksPerMinute,
        ...(l5Unclocked ? { miaFound: false } : {}),
      },
      'nonzero player windups in each combat policy',
      l5Unclocked ? undefined : combat.seconds > 1 ? combat.attacks > 0 : undefined,
    );
    if (!competent && attack.firstAttackSeconds !== undefined) {
      const miaFound =
        receipt.level === 'L5' &&
        state.l5?.survivors.some(survivor => survivor.key === l5.firstRescue.route[0] && survivor.status !== 'hidden');
      const noClockYet = receipt.level === 'L5' && !miaFound;
      const firstPass =
        combat.firstAttackSeconds !== null
          ? combat.firstAttackSeconds <= attack.firstAttackSeconds
          : noClockYet
            ? undefined
            : combat.seconds >= attack.firstAttackSeconds
              ? false
              : undefined;
      add(
        attack.id,
        receipt.level === 'L5'
          ? 'stationary first real player attack (Mia-found clock)'
          : 'stationary first real player attack (phase clock)',
        { seconds: combat.firstAttackSeconds, windowSeconds: combat.seconds, miaFound: receipt.level === 'L5' ? !!miaFound : undefined },
        `≤${attack.firstAttackSeconds} s after Mia is found`,
        firstPass,
      );
    }
    // A naturally completed defense is a whole phase even when the first-of
    // fallback rule ends it before twenty seconds. Truncated samples still wait.
    const finishedDefense =
      receipt.level === 'L3' &&
      combat.seconds > 0 &&
      observation.ledger.some(
        event => event.type === 'l3.fallback' && Math.abs(event.tick / 60 - combat.startSeconds - combat.seconds) <= 1 / 60 + 1e-6,
      );
    const completedAssignedPhase = competent && ['L1', 'L2', 'L3'].includes(receipt.level) && receipt.run?.completed && combat.seconds > 0;
    // L8's competent route still has an explicit breach-phase attacks/minute
    // target. The native phase ledger supplies that window after the 60 s calm.
    if (!competent || ['L1', 'L2', 'L3', 'L5', 'L6', 'L7', 'L8'].includes(receipt.level))
      number(
        attack.id,
        'real player/group windups per minute',
        !l5Unclocked && (combat.seconds >= 20 || finishedDefense || completedAssignedPhase)
          ? combat.attacksPerMinute + (attack.includeGroup ? combat.groupAttacksPerMinute : 0)
          : null,
        attack.perMinute,
        Infinity,
      );
    if (attack.reachPercent !== undefined)
      number(
        attack.id,
        'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        combat.boundedPaths?.samples ? combat.boundedPaths.minimumPercent : null,
        attack.reachPercent,
        100,
      );
    if (receipt.level === 'L4')
      add(
        attack.id,
        'post-opening legal ground or barrier path for every sampled infected',
        combat.legalPaths ?? null,
        'every sampled infected has a proven legal route after first physical breach/gate opening; any unproven route keeps the no-permanent-trap clause open',
        combat.legalPaths?.samples && combat.legalPaths.minimumPercent === 100 ? true : undefined,
      );
  }
  levelRows[receipt.level as RunnerLevel]({
    receipt,
    add,
    number,
    observation: observation as RowContext['observation'],
    threat,
    initial,
    final,
    state,
    competent,
    phase,
    offered,
    attack,
    distances,
  });
  return checks;
}

/** Only these rows have all clauses covered by the current native checks at both qualities. */
export const completeNativeRows = new Map<string, { clause: string; policy: string; level?: string }[]>([
  [
    'L10-14',
    [
      'continuous physical epilogue control and final camera pullback',
      'actual cure front recovery immunity and all species fixture',
      'reviewed actual mist title credits and menu sequence',
    ].map(clause => ({ clause, policy: 'physical-epilogue' })),
  ],
  ['G-10', [{ clause: 'moving approach collection for every pickup class', policy: 'controlled-fixture', level: 'L6' }]],
  [
    'G-11',
    [
      ...Array.from({ length: 10 }, (_, i) => ({
        clause: 'duplicate pickup transactions since the last restore',
        policy: 'complete',
        level: `L${i + 1}`,
      })),
      { clause: 'pickup remains removed for 120 ticks after transaction', policy: 'controlled-fixture', level: 'L1' },
    ],
  ],
  ['G-12', [{ clause: '35-follower production eligibility and cap', policy: 'controlled-fixture', level: 'L7' }]],
  ['G-24', [{ clause: 'production enemy-bar eligibility at interaction boundaries', policy: 'controlled-fixture', level: 'L8' }]],
  [
    'G-16',
    Array.from({ length: 10 }, (_, i) => ({
      clause: 'weapons offered in the ordinary initial racks',
      policy: 'complete',
      level: `L${i + 1}`,
    })),
  ],
  [
    'G-25',
    Array.from({ length: 10 }, (_, i) => ({
      clause: 'physical WASD/mouse full-level browser console',
      policy: 'real-input-webgl2',
      level: `L${i + 1}`,
    })),
  ],
  ['L1-01', ['native mission graph completion', 'mission deadline and initial weapons'].map(clause => ({ clause, policy: 'complete' }))],
  ['L1-02', ['initial civilian entity census', 'morning infected/combat census'].map(clause => ({ clause, policy: 'complete' }))], // Exact-clause review supplies the sixty-second facing observation.
  ['L1-03', []], // Entire criterion is an objective visual sequence; exact-clause review is mandatory.
  ['L1-04', []], // Entire criterion requires an exact-clause visual comparison with PROD in both qualities.
  ['L1-06', [{ clause: 'observed front-door crossing order and departure headings', policy: 'controlled-fixture' }]],
  [
    'L1-07',
    [
      'remote idle initial five infected',
      'remote idle living infected at120s',
      'remote idle living infected at240s',
      'remote idle every additional turn follows a bite',
      'remote observer remains undisturbed',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    'L1-08',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    'L1-09',
    ['production L1 tier run-speed bounds', 'equal-tier spawn share faster than4.5m/s'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  ['L1-12', []], // Exact-clause review supplies the physical alley passage and fence pixels.
  ['L1-11', []], // Exact-clause review supplies actual physical motion and same-side fence/wall proof.
  ['L1-10', []], // Exact-clause review supplies the scoped natural first-encounter same-ID warning proof.
  [
    'L1-13',
    [
      'weapon.fists hits to incapacitate native regular',
      'weapon.bat hits to incapacitate native regular',
      'ordinary first bat acquisition at garage',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L1-15', []], // Exact-clause review supplies physical final entry and actual gate/corgi/live-AI proof.
  ['L1-14', [{ clause: 'admitted garage refuge residents', policy: 'complete' }]], // Exact-clause observation also requires emergence and actual forecourt positions.
  [
    'L2-01',
    ['calm combat and alarm/crew clocks', 'initial bench civilian identity census (seat geometry unreviewed)'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  ['L2-02', [{ clause: 'native no-axe completion (rack pixels remain open)', policy: 'controlled-fixture' }]],
  [
    'L2-03',
    ['native ride seating and timing', 'native seven-person seated roster and complete exit/control clocks'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    'L2-04',
    ['arrival/exit/doors event order', 'door forcing duration', 'nearest living infected before doors open'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  ['L2-05', ['prepared trapped civilian identities', 'first release after doors open'].map(clause => ({ clause, policy: 'complete' }))],
  [
    'L2-06',
    [
      { clause: 'native admitted ambush source counts and angular separation', policy: 'controlled-fixture' },
      ...['complete', 'stationary'].map(policy => ({ clause: 'maximum admitted ambush identity ledger before retry thinning', policy })),
    ],
  ],
  [
    'L2-07',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    'L2-09',
    ['mortal aggressive axe lesson death', 'uninterrupted protected aggressive live census at10/90s'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    'L2-10',
    ['axe single/roundhouse target selection', 'axe measured roundhouse displacement'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    'L2-11',
    [
      'native ordinary-route bridge-start population and route singles',
      'native axe-route bridge-start escape-area census, groups, chase share and scattered singles',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L2-13', [{ clause: 'native visible runner-to-calm pedestrian propagation', policy: 'controlled-fixture' }]],
  [
    'L2-08',
    [
      'idle snowball live infected census',
      'idle firefighter combat and turns',
      'idle every firefighter has no story immunity after doors open',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    'L2-12',
    ['competent bridge player attack rate', 'visible infected encountered per30m of actual bridge route'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    'L3-01',
    [
      { clause: 'actual handgun pickup clock', policy: 'complete' },
      ...['actual first handgun acquisition clock', 'handgun hits versus40 HP specimen'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ], // Exact-clause review additionally supplies armory location and actual600-shot/full-HUD proof.
  ['L2-14', [{ clause: 'maximum admitted Elm cluster identities before retry thinning', policy: 'complete' }]],
  [
    'L2-15',
    [
      { clause: 'prepared checkpoint officers', policy: 'complete' },
      { clause: 'prepared checkpoint civilians', policy: 'complete' },
      { clause: 'gate close and post-close infected crossings', policy: 'controlled-fixture' },
    ],
  ],
  ['L3-05', []], // Exact-clause review covers the actual camera scale and fight framing.
  ['L3-14', [{ clause: 'actual army soldier identities', policy: 'complete' }]], // Exact-clause review supplies buses, vehicles, rest, ring and evacuation.
  ['L3-15', []], // Exact-clause review requires the actual80-infected rendered horde.
  [
    'L3-03',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    'L3-04',
    [
      'exact first-of fallback boundary and cause',
      'idle fallback deadline and officer identity/uniform',
      'controlled first-of fallback boundaries',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L3-07', [{ clause: 'mortal segment1 officers land hits and player damage', policy: 'controlled-fixture' }]],
  [
    'L3-08',
    ['authored segment populations before admission/death relief', 'median live within30m by traversed segment and concurrent cap'].map(
      clause => ({ clause, policy: 'controlled-fixture' }),
    ),
  ],
  ['L3-09', [{ clause: 'native admitted sprinter fraction', policy: 'controlled-fixture' }]],
  [
    'L3-10',
    [
      'native idle pressure schedule and offscreen source band',
      'native idle pressure actual admissions per full ten-second window',
      'native pressure queued admissions stop on advance',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ], // Exact-clause review must cover the remaining progress lines.
  [
    'L3-11',
    [
      { clause: 'competent player attack rate on checkpoint route', policy: 'complete' },
      ...['initial authored medkit entities by street', 'mortal newbie time below20percent HP'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
  [
    'L4-01',
    [
      ...['convoy vehicle identities', 'convoy duration'].map(clause => ({ clause, policy: 'complete' })),
      ...['courier control restored after actual convoy stop', 'full passenger bus parks inside the military perimeter'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
  ['L4-15', [{ clause: 'actual military-wall capsule solidity and bounded isometric camera family', policy: 'controlled-fixture' }]],
  ['L4-14', [{ clause: 'actual cellar-entry live damage and renderer scorch census', policy: 'controlled-fixture' }]],
  ['L4-18', [{ clause: 'reviewed clean living plaza and readable battle courier', policy: 'real-input-webgl2' }]],
  [
    'L4-16',
    [
      { clause: 'uninterrupted standing bar interaction with E continuously false', policy: 'controlled-fixture' },
      ...[
        'actual cellar entrant roster',
        'decoded low-pass battle audible after barring',
        'actual same-basement L5 handover',
        'reviewed visible companion in cellar',
      ].map(clause => ({ clause, policy: 'real-input-webgl2' })),
    ],
  ],
  ['L5-02', [{ clause: 'actual opening objective silence allied-fire and moving-vehicle clocks', policy: 'controlled-fixture' }]],
  ['L5-03', [{ clause: 'actual initial infected positions accepted cohorts and all street bands', policy: 'controlled-fixture' }]],
  [
    'L5-14',
    [
      { clause: 'sun intensity state multiplier at metro/end', policy: 'complete' },
      { clause: 'reviewed four exact matched L4 L5 camera pairs', policy: 'controlled-fixture' },
    ],
  ],
  ['L5-13', [{ clause: 'zero-survivor ordinary route and rescued result', policy: 'controlled-fixture' }]],
  ['L5-11', [{ clause: 'reviewed heroine colour in fog and bus hiding-place readability', policy: 'real-input-webgl2' }]],
  [
    'L5-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (Mia-found clock)', policy: 'stationary' },
      { clause: 'competent route visible infected encounters per40m', policy: 'complete' },
    ],
  ],
  [
    'L5-01',
    [
      'authored shotgun start distance and moving approach pickup',
      'one close shotgun shell incapacitates60HP regular',
      'two close shotgun shells incapacitate300HP Alpha within0.6s',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  ['L5-04', [{ clause: 'living Alphas have body-clear routes after actual cellar exit', policy: 'controlled-fixture' }]],
  [
    'L6-01',
    [
      ...['initial shelter occupant identities', 'initial shelter roster full health'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'actual carried shelter identities routines and stowed guns', policy: 'controlled-fixture' },
    ],
  ],
  ['L6-06', [{ clause: 'six alternating entries and all admitted bodies on reachable tracks', policy: 'controlled-fixture' }]],
  ['L6-11', [{ clause: 'ordinary complete and evade-only rescue outcome', policy: 'controlled-fixture' }]],
  [
    'L6-12',
    [
      { clause: 'result roster accounting', policy: 'complete' },
      { clause: 'drawn and solid Northgate caption framing and exact counts', policy: 'controlled-fixture' },
    ],
  ],
  ['L6-14', [{ clause: 'measured underground contrast and brightest infected eyes matrix', policy: 'controlled-fixture' }]],
  ['L6-02', [{ clause: 'actual headlamp approach persistence head-following beam and no new weapons', policy: 'controlled-fixture' }]],
  ['L6-03', [{ clause: 'actual first breach bang clock and six shelter-floor arrivals', policy: 'controlled-fixture' }]],
  [
    'L6-04',
    [
      ...['second breach delay', 'second-wave admitted identities', 'second-wave source accesses'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'actual second breach arrivals power and abandon condition', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L4-06',
    ['first physical breach level clock', 'living infected at first breach', 'sustained plaza living minimum after +45 s'].map(clause => ({
      clause,
      policy: 'stationary',
    })),
  ],
  ['L4-08', [{ clause: 'actual Alpha admission directions and line hits', policy: 'controlled-fixture' }]],
  ['L4-03', [{ clause: 'actual MG pickup klaxon and attack start share simulation tick', policy: 'real-input-webgl2' }]],
  ['L4-02', [{ clause: 'pre-pickup reception census routines separation and reviewed calm visuals', policy: 'real-input-webgl2' }]],
  [
    'L4-04',
    ['complete', 'stationary'].flatMap(policy =>
      [
        'soldiers at turn',
        'civilian census at turn excluding soldiers',
        'actual armed civilian share at turn',
        'every war tick observed from turn through line break',
        'war living infected plus reserved slots and pending turns',
        'war living character identity census',
      ].map(clause => ({ clause, policy })),
    ),
  ],
  [
    'L4-09',
    [
      ...[
        'line1 actual beat after first turn',
        'nests actual beat after first turn',
        'armor actual beat after first turn',
        'fallback after third line break',
      ].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'opening-fight has no gameplay camera takeover', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L6-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['l6.breach1', 'l6.breach2'].map(name => ({ clause: `stationary first attack after ${name}`, policy: 'stationary' })),
    ],
  ],
  [
    'L6-07',
    [
      'ordinary retreat route completion',
      'retreat player/group windups per minute',
      'actual HP lost during retreat',
      'retreat concurrent infected cap',
    ].map(clause => ({ clause, policy: 'complete' })),
  ],
  [
    'L7-01',
    [
      { clause: 'native launcher horizontal distance from night-exit checkpoint', policy: 'complete' },
      ...['physical launcher approach pickup and first rocket frame gate', 'reviewed actual launcher first-rocket captures'].map(
        clause => ({ clause, policy: 'physical-pickup' }),
      ),
    ],
  ],
  [
    'L7-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (phase clock)', policy: 'stationary' },
      { clause: 'three road-connected arrival directions within five seconds per street fight', policy: 'direction-trace' },
    ],
  ],
  [
    'L7-08',
    [
      'initial admitted final horde census with canonical control',
      'physical rocket-cleared disc used by living carried human',
      'reviewed physical corridor strips',
    ].map(clause => ({ clause, policy: 'physical-corridor' })),
  ],
  [
    'L10-08',
    [
      'physical five-region road framing matrix',
      'production road and finale maximal zoom clamp',
      'reviewed night road verges clothing and natural ground-slam telegraph',
    ].map(clause => ({ clause, policy: 'physical-framing' })),
  ],
  [
    'L7-06',
    ['physical Harbor and Lakeshore corridor routes with current bounds sweep', 'screenshot-only wrong-turn and route-clarity review'].map(
      clause => ({ clause, policy: 'physical-routes' }),
    ),
  ],
  [
    'L7-11',
    ['continuous physical departure duration and bus displacement', 'reviewed complete cinematic visual strip'].map(clause => ({
      clause,
      policy: 'physical-departure',
    })),
  ],
  [
    'L7-12',
    ['physical rocket and horde player contrast matrix', 'reviewed ruined-city and Alpha motion frames'].map(clause => ({
      clause,
      policy: 'physical-readability',
    })),
  ],
  [
    'L7-03',
    [
      'physical rocket cadence and overlapping flight',
      'clicked empty-ground impact',
      'one physical rocket kills24-body three-metre cohort',
      'three-metre movement gap in controlled cohort',
      'reviewed night rockets blood and pointblank impact peak',
      'physical rocket first-hit detonation',
      'physical rocket catalog max-range detonation',
    ].map(clause => ({ clause, policy: 'real-input-webgl2' })),
  ],
  [
    'L7-04',
    ['actual resident and later regular admissions', 'actual resident and later Alpha admissions', 'concurrent cap'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  ['L6-13', [{ clause: 'ordinary fists-only route completion', policy: 'controlled-fixture' }]],
  ['L6-10', [{ clause: 'native fixed-gate/platform marker trajectory', policy: 'controlled-fixture' }]],
  [
    'L6-08',
    [
      { clause: 'observed human follower pace versus phase group median', policy: 'complete' },
      { clause: 'all original follower settled speed and per-ID visible bars', policy: 'controlled-fixture' },
    ],
  ],
  ['L6-09', [{ clause: 'actual gates width collision endurance refusal and persistent prompt', policy: 'controlled-fixture' }]],
  [
    'L9-06',
    [
      'six authored physical routes remain driveable',
      'three physical offroad stall and reverse recoveries',
      'reviewed world arrow absence and exact durability HUD',
    ].map(clause => ({ clause, policy: 'physical-wedge' })),
  ],
  [
    'L9-09',
    [
      'actual terrain GLB shared-edge heights',
      ...['road', 'countryside', 'dry-shortcut'].map(r => `${r} physical streaming residency and continuous input`),
    ].map(clause => ({ clause, policy: 'streaming-physical' })),
  ],
  ['L9-01', [{ clause: 'physical carried start control and reviewed occupants', policy: 'real-input-webgl2' }]],
  ['L9-08', [{ clause: 'actual crossing transaction into L10', policy: 'controlled-fixture' }]],
  [
    'L9-02',
    [
      { clause: 'actual admitted route group census and driven detour clearance', policy: 'controlled-physical' },
      ...['road', 'countryside', 'dry-shortcut'].map(route => ({
        clause: `${route} actual WASD detour around every group`,
        policy: 'real-input-detour',
      })),
    ],
  ],
  [
    'L9-04',
    [
      ...['shortcut durability billing per unique contact onset', 'stopped-surround attacks deal10 damage after at least0.6s windup'].map(
        clause => ({ clause, policy: 'controlled-fixture' }),
      ),
      ...['physical matched safe route retains more durability than shortcut', 'physical route contact and attack billing'].map(clause => ({
        clause,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    'L10-10',
    [
      { clause: 'actual eligible charge ticks and increments', policy: 'complete' },
      ...[
        'charge inside/outside/dead/resume boundary and pause instruction',
        'minigun rounds and heat per full-speed second',
        'minigun overheat lock',
        'minigun unlock threshold',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
    ],
  ],
  [
    'L10-13',
    [
      { clause: 'release transaction observed prerequisites', policy: 'complete' },
      { clause: 'release predicate missing-prerequisite matrix', policy: 'controlled-fixture' },
    ],
  ],
  // PO 2026-11-08: these compound rows retain explicit visual/controlled
  // clauses. Native route observations alone cannot close them.
  [
    'L10-01',
    [
      ...['first-minute regular infected peak', 'first-minute dog peak', 'first-minute ordinary Alpha peak'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'reviewed wreck corn farms and livestock', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-02',
    [
      ...['Mega first widest-frame sighting', 'distinct route sections with close Mega encounters'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'physical gap escape and pre-finale immunity', policy: 'controlled-fixture' },
      { clause: 'Mega world bar hidden before cure installation', policy: 'controlled-fixture' },
      { clause: 'reviewed Mega health bar hidden before cure installation', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-03',
    [
      ...['native story route reaches credits', 'route duration near fifteen-minute target'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'reviewed ordered place-specific story regions', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-04',
    [
      ...[
        'ordinary route concurrent bound',
        'infected move before first widest-frame entry',
        'longest gap between encounters on the complete route',
      ].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'observed quiet stretches and authored scare cadence', policy: 'complete' },
    ],
  ],
  [
    'L10-05',
    [
      'crash-site machete is a visible, walkable one-time pickup within ~6 m of the unarmed start',
      'inventory alone does not release enemies at the crash start',
      'inventory alone does not change admissions at pickup locations',
      'five retained approach pickups and story-only objectives',
      'inventory alone cannot release enemies',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    'L10-06',
    [
      ...[
        'native dog speed ratio',
        'actual dog hit damage/reach',
        'actual dog telegraph duration',
        'dog cooldown between hit and next windup',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
      ...[0.5, 1.5].map(zoom => ({
        clause: `reviewed living infected dog distinct from corgi at zoom${zoom}`,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    'L10-07',
    [
      { clause: 'continuous Mega maximum step', policy: 'complete' },
      { clause: 'body clearance and longer gap detours', policy: 'controlled-fixture' },
      ...['reviewed real-position pulsing red Mega dot', 'actual paired audio gains increase at closer distance'].map(clause => ({
        clause,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    'L10-09',
    [
      { clause: 'safe indoor cast and exact continuity dialogue', policy: 'controlled-fixture' },
      { clause: 'reviewed hangar enclosure cast and props', policy: 'real-input-webgl2' },
      { clause: 'natural hangar handoff restores full selectable arsenal', policy: 'complete' },
      { clause: 'canister slot movement and checkpoint restoration', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L10-11',
    [
      ...['hold player windups per minute', 'hold bounded-path reachable share'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'bounded final assault crowd peak', policy: 'stationary' },
      { clause: 'reinforcements continue after charging', policy: 'controlled-fixture' },
    ],
  ],
  [
    'L10-12',
    [
      { clause: 'Mega world bar shown after cure installation', policy: 'controlled-fixture' },
      { clause: 'reviewed Mega health bar shown after cure installation', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L10-15',
    [
      'cure-crash',
      'cure-residential',
      'cure-industrial',
      'cure-military',
      'cure-research-entry',
      'cure-research',
      'cure-corridor',
      'cure-complex',
      'cure-disperse-ready',
    ].flatMap(checkpoint => [
      { clause: `mortal regional checkpoint ${checkpoint} (cure/boss comparison still partial)`, policy: 'checkpoint-death-fixture' },
      { clause: `cure and boss HP/death snapshot at ${checkpoint}`, policy: 'checkpoint-death-fixture' },
    ]),
  ],
  [
    'L7-10',
    [
      { clause: 'every living roster identity boarded', policy: 'complete' },
      ...[
        'actual passenger door-entry spacing',
        'living infected remaining when boarding has finished',
        'offscreen stalled boarding recovery after20s',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
    ],
  ],
  [
    'L8-04',
    [
      ...[
        'breach active-sim clock',
        'distinct tunnel outlets',
        'actual first packet per tunnel outlet',
        'first ordinary visible actor outlet start window',
        'actual tunnel outlet separation',
      ].map(clause => ({ clause, policy: 'complete' })),
      ...[0, 1, 2, 3].map(n => ({ clause: `tunnel${n} physical timed emergence and reviewed strip`, policy: 'physical-breach' })),
    ],
  ],
  [
    'L8-03',
    [
      { clause: 'actual calm local census and purposeful routines', policy: 'calm-population' },
      { clause: 'outside wall pursuit cannot cross or damage occupants', policy: 'calm-population' },
      { clause: 'reviewed physical calm activity clips', policy: 'real-input-calm' },
    ],
  ],
  [
    'L8-05',
    [
      'actual admitted Alphas over observed route',
      'concurrent cap',
      'unprotected local-threat victim class coverage',
      'all five same-ID species convert after actual bites',
    ].map(clause => ({ clause, policy: 'complete' })),
  ],
  [
    'L8-10',
    ['production L8 to L9 handover first frame within6s', 'actual physical departure APC identity durability and seats retained'].map(
      clause => ({ clause, policy: 'production-handover' }),
    ),
  ],
  [
    'L8-09',
    [
      { clause: 'every living native group identity seated', policy: 'complete' },
      ...[
        'actual complete passenger identity boarding and wait gate',
        'every outside waiting healthy survivor has production radar guidance',
        'actual departure APC is unarmed',
      ].map(clause => ({ clause, policy: 'boarding-sweep' })),
    ],
  ],
  [
    'L8-08',
    [
      ...['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].map(
        species => `reviewed original ${species} conversion and moving paired views`,
      ),
      'reviewed physical canopy night readability',
      'reviewed physical postbreach-canopy night readability',
    ].map(clause => ({ clause, policy: 'physical-animal' })),
  ],
  [
    'L8-07',
    ['native escape marker remains fixed at APC', 'two independent body-clear enclosure exits at2.5m width'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    'L8-06',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (phase clock)', policy: 'stationary' },
    ],
  ],
  [
    'L7-07',
    ['corridor marker identity changes', 'every corridor HUD counter matches independent live roster census'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    'L8-01',
    [
      ...['new weapon pickup census', 'observed route weapon pickup transactions'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'actual carried L7 roster full health racks and selected weapon', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L8-02',
    [
      { clause: 'native calm marker and infected attack event state (HUD text requires browser)', policy: 'complete' },
      { clause: 'carried real-input 60-second opening objective and marker audit', policy: 'real-input-webgl2' },
    ],
  ],
  [
    'L9-03',
    ['road', 'countryside', 'dry-shortcut'].map(route => ({
      clause: `${route} full driving camera visibility`,
      policy: 'real-input-webgl2',
    })),
  ],
  ['L9-05', [{ clause: 'physical zero-HP speed smoke and continued driving', policy: 'controlled-physical' }]],
  [
    'L9-07',
    [
      ...['canonical', 'zero'].map(mode => ({ clause: `${mode} crash once and wreck objective ordering`, policy: 'controlled-fixture' })),
      { clause: 'physical full and zero whole-body crash and objective ordering', policy: 'controlled-physical' },
    ],
  ],
  [
    'L7-02',
    ['selectable story weapons after native launcher pickup', 'actual L6 carried identities full-health formation and arsenal'].map(
      clause => ({ clause, policy: 'complete' }),
    ),
  ],
]);
