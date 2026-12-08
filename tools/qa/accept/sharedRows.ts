import type { NativeReceipt } from './probe';
import type { PhaseReceipt } from './census';
import { measureFollowerPaceGroup, measureFollowerWait } from './followerPace';
import { evaluateCohort } from './cohort';
import { evaluateRate } from './rateVerdict';
import { followerPaceVerdict } from '../threat/followerPace';
import { combatTarget, globalTargets, startArsenal, waveRole } from '../acceptance/targets';
import { levelQa, levelQaPackages } from '../acceptance/levels/registry';

/** Shared acceptance rows over one completed native receipt; level-specific rows stay in the registered row modules. */
type Observation = NonNullable<NativeReceipt['observation']> & {
  initial: NonNullable<NativeReceipt['observation']>['initial'] & {};
  final: NonNullable<NativeReceipt['observation']>['final'] & {};
};
type Snapshot = NonNullable<Observation['final']>;

export interface SharedRowContext {
  receipt: NativeReceipt;
  course: Pick<SharedRowContext, 'add' | 'number'>;
  observation: Observation;
  threat: NativeReceipt['threat'];
  initial: NonNullable<Observation['initial']>;
  final: Snapshot;
  state: Snapshot['mission'];
  competent: boolean;
  phase(key: string): PhaseReceipt | undefined;
  add(id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath?: string): void;
  number(id: string, clause: string, value: number | null | undefined, min: number, max: number): void;
}

export function evaluateSharedRows(context: SharedRowContext) {
  const { offered, distances } = evaluateGlobalRows(context);
  const attack = evaluateThreatRows(context);
  return { offered, attack, distances };
}

function evaluateGlobalRows({ course, receipt, observation, threat, initial, competent, add, number }: SharedRowContext) {
  // Globals are evaluated first for every selected level. Rendering/timing clauses remain explicitly open.
  number(
    'G-05',
    'native concurrent infected peak (no frame/performance measurement)',
    observation.peakAlive,
    0,
    globalTargets.infectedPeak.max,
  );
  const moving = observation.markers.filter(marker => marker.maxDisplacement > 0.01);
  const handoff = levelQaPackages().flatMap(qa => qa.acceptance.markerHandoffs);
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
  evaluateFollowerPaceRows({ course, receipt, observation, threat, competent, add });
  // PO 2026-11-19 s190: every level has an exact authored opening arsenal; L8 is observed after the gate takes only the rocket.
  const offered = [...new Set([...(initial.racks?.LEFT ?? []), ...(initial.racks?.RIGHT ?? [])])].filter(
    id => id.startsWith('weapon.') && !['weapon.fists', 'weapon.kick'].includes(id),
  );
  const expected = startArsenal(receipt.level);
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
  return { offered, distances };
}

function evaluateFollowerPaceRows({
  course,
  receipt,
  observation,
  threat,
  competent,
  add,
}: Pick<SharedRowContext, 'course' | 'receipt' | 'observation' | 'threat' | 'competent' | 'add'>) {
  if (competent) {
    const paces = (threat?.phases ?? [])
      .filter(row => row.key.startsWith('step/'))
      .flatMap(row => {
        const measured = measureFollowerPaceGroup(row.followerSpeeds, observation.corgi.ids);
        return measured.rows.filter(follower => !observation.corgi.ids.includes(follower.id)).map(follower => ({
          phase: row.key,
          id: follower.id,
          samples: follower.samples,
          median: follower.median,
          groupMedian: measured.groupMedian,
          ratio: follower.ratio,
          pass: follower.pass,
        }));
      });
    const multiSeed = !!receipt.seedReceipts || levelQa(receipt.level).native.verdict.multiSeedPace;
    const paceRunCount = levelQa(receipt.level).native.verdict.paceRunCount;
    const paceVerdict = multiSeed ? followerPaceVerdict(receipt.followerPaceSeeds ?? (receipt.seedReceipts ? [receipt, ...receipt.seedReceipts].map(row => ({
      seed: row.seed, valid: !!row.run?.completed && !row.error, companions: row.observation?.corgi.ids ?? [], phases: row.threat?.phases ?? [],
    })) : []), { stepsOnly: true, humansOnly: true, runCount: paceRunCount, mean: paceRunCount === 10 }) : null;
    const paceValues = multiSeed ? paceVerdict : paces;
    const pacePass = multiSeed
      ? paceVerdict?.pass
      : paces.length
        ? paces.every(pace => pace.pass === true)
        : undefined;
    add(
      'G-13',
      'each observed follower median versus its phase group median',
      paceValues,
      `every ratio ≥${globalTargets.followerPace.ratio}; ≥${globalTargets.followerPace.minSamples} walking samples/follower`,
      pacePass,
    );
    const escortRow = levelQa(receipt.level).acceptance.escortRow;
    if (escortRow)
      add(
        escortRow,
        'observed human follower pace versus phase group median',
        paceValues,
        `every ratio≥${globalTargets.followerPace.ratio}; bar pixels and absolute formation remain open`,
        pacePass,
      );
    const wait = threat?.followerWait;
    const waitVerdict = wait ? measureFollowerWait(wait.escortTicks, wait.stationaryFarTicks) : { share: null, pass: undefined };
    course.add(
      'G-13',
      'stationary far-follower time upper bound',
      wait ?? null,
      `actual waiting ≤${globalTargets.followerPace.waitingShare * 100}%; a bound above ${globalTargets.followerPace.waitingShare * 100}% is inconclusive`,
      // The measurement is an upper bound: within the limit proves the row, above it stays inconclusive.
      waitVerdict.pass === true ? true : undefined,
    );
  }
}

function evaluateThreatRows(context: SharedRowContext) {
  const { course, receipt, threat, competent, phase, add } = context;
  const policy = levelQa(receipt.level).acceptance;
  // Measure announced cohorts on moving routes and stationary controls.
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
    const verdict = evaluateCohort(wave);
    add(
      'G-22',
      `announcement cohort ${wave.key}`,
      { seconds: wave.observedSeconds, spawned: wave.spawned, firstAttackSeconds: wave.firstAttackSeconds, flags: wave.flags },
      `≥${cohort.minMembers} admitted cohort members`,
      verdict.countPass,
    );
    if (opening && !competent)
      course.add(
        'G-22',
        `announcement first attack ${wave.key}`,
        { seconds: wave.observedSeconds, firstAttackSeconds: wave.firstAttackSeconds },
        `real player windup within${cohort.firstAttackSeconds} s`,
        verdict.attackPass,
      );
  }

  const attack = combatTarget(receipt.level),
    combat = attack && phase(attack.window);
  if (attack && combat) {
    const clock = policy.clock(context);
    course.add(
      attack.id,
      'combat hard rule on actual player windups',
      {
        seconds: combat.seconds,
        playerWindups: combat.attacks,
        groupWindups: combat.groupAttacks,
        attacksPerMinute: combat.attacksPerMinute,
        ...clock.hardFields,
      },
      'nonzero player windups in each combat policy',
      clock.unclocked ? undefined : combat.seconds > 1 ? combat.attacks > 0 : undefined,
    );
    if (!competent && attack.firstAttackSeconds !== undefined) {
      const firstPass =
        combat.firstAttackSeconds !== null
          ? combat.firstAttackSeconds <= attack.firstAttackSeconds
          : clock.noClockYet
            ? undefined
            : combat.seconds >= attack.firstAttackSeconds
              ? false
              : undefined;
      course.add(
        attack.id,
        clock.firstClause,
        { seconds: combat.firstAttackSeconds, windowSeconds: combat.seconds, ...clock.firstFields },
        `≤${attack.firstAttackSeconds} s after Mia is found`,
        firstPass,
      );
    }
    // A naturally completed defense is a whole phase even when the first-of
    // fallback rule ends it before twenty seconds. Truncated samples still wait.
    const finishedDefense = policy.finishedDefense(context, combat);
    const completedAssignedPhase = competent && policy.completedPhase && receipt.run?.completed && combat.seconds > 0;
    if (!competent || policy.skilledRate)
      {
        const rate = evaluateRate(
          !clock.unclocked && (combat.seconds >= 20 || finishedDefense || completedAssignedPhase)
            ? combat.attacksPerMinute + (attack.includeGroup ? combat.groupAttacksPerMinute : 0)
            : null,
          attack.perMinute,
        );
        course.add(attack.id, 'real player/group windups per minute', rate.value, `≥${attack.perMinute}`, rate.pass);
      }
    if (attack.reachPercent !== undefined)
      course.number(
        attack.id,
        'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        combat.boundedPaths?.samples ? combat.boundedPaths.minimumPercent : null,
        attack.reachPercent,
        100,
      );
    policy.report(context, attack, combat);
  }
  return attack;
}
