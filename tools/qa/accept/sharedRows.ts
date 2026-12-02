import type { NativeReceipt } from './probe';
import type { PhaseReceipt } from './census';
import { median } from './census';
import { followerPaceVerdict } from '../threat/followerPace';
import { combatTargets, globalTargets, startArsenal, waveRole } from '../acceptance/targets';
import type { RunnerLevel } from '../../sim-runner/levels';
import { l5 } from '../../../src/levels/L5/data';

/** Shared acceptance rows over one completed native receipt; level-specific rows stay in the registered row modules. */
type Observation = NonNullable<NativeReceipt['observation']> & {
  initial: NonNullable<NativeReceipt['observation']>['initial'] & {};
  final: NonNullable<NativeReceipt['observation']>['final'] & {};
};
type Snapshot = NonNullable<Observation['final']>;

export interface SharedRowContext {
  receipt: NativeReceipt;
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

function evaluateGlobalRows({ receipt, observation, threat, initial, competent, add, number }: SharedRowContext) {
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
  evaluateFollowerPaceRows({ receipt, observation, threat, competent, add });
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
  return { offered, distances };
}

function evaluateFollowerPaceRows({ receipt, observation, threat, competent, add }: Pick<SharedRowContext, 'receipt' | 'observation' | 'threat' | 'competent' | 'add'>) {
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
 }

function evaluateThreatRows({ receipt, observation, threat, state, competent, phase, add, number }: SharedRowContext) {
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
  return attack;
}
