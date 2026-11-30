import { cureRadius } from '../../../src/data/cureDust';
import type { L8PathProof } from './fix55-l8-paths';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { NativeReceipt } from './probe';
import { l3SeedVerdict } from '../threat/l3SeedVote';
import { l3WaveCount } from '../../../src/data/l3';
import { l5 } from '../../../src/data/l5';
import type { PhaseReceipt } from '../threat/observer';
import { median } from '../threat/observer';
import { followerPaceVerdict } from '../threat/followerPace';
import {
  combatTargets,
  extraThreatWindows,
  globalTargets,
  l4HoldTargets,
  skilledTargets,
  startArsenal,
  waveRole,
} from '../acceptance/targets';
import type { RunnerLevel } from '../../sim-runner/levels';

export type Verdict = 'PASS' | 'FAIL' | 'NOT CHECKED';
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
    low = receipt.tier === 'low',
    competent = receipt.policy === 'complete';
  const phase = (key: string): PhaseReceipt | undefined => threat?.phases.find(p => p.key === key);

  // Globals are evaluated first for every selected level. Rendering/timing clauses remain explicitly open.
  number(
    'G-05',
    'native concurrent infected peak (no frame/performance measurement)',
    observation.peakAlive,
    0,
    low ? globalTargets.infectedPeak.low : globalTargets.infectedPeak.high,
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
    `exact authored set (src/data/levelStartWeapons): ${JSON.stringify(expected)}`,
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
  const s1 = state.l1,
    s2 = state.l2,
    s3 = state.l3,
    s4 = state.l4,
    s5 = state.l5,
    s6 = state.l6;
  switch (receipt.level) {
    case 'L1': {
      if (competent) {
        add('L1-01', 'native mission graph completion', receipt.run?.outcome, 'complete', receipt.run?.completed);
        add(
          'L1-01',
          'mission deadline and initial weapons',
          { deadline: initial.deadline, weapons: offered },
          'no global fail timer; no starting weapons',
          initial.deadline === null && offered.length === 0,
        );
      }
      number('L1-02', 'initial civilian entity census', initial.census.filter(e => e.civilian && !e.infected && !e.animal).length, 50, 60);
      add(
        'L1-02',
        'morning infected/combat census',
        observation.calm,
        'zero infected and combat events during morning',
        observation.calm.ticks ? observation.calm.maxAlive === 0 && observation.calm.combatEvents === 0 : undefined,
      );
      const calm = observation.phaseStarts.find(p => p.phase === 'calm'),
        accident = observation.phaseStarts.find(p => p.phase === 'accident');
      number('L1-05', 'objective-free calm controller interval', calm && accident ? (accident.tick - calm.tick) / 60 : null, 4, 6);
      number('L1-06', 'native Annex exit identities', s1?.exitIds.length, 5, 5);
      add(
        'L1-06',
        'technician is first exit identity',
        s1 ? { technician: s1.techId, exits: s1.exitIds, headings: s1.exitHeadingsDeg } : null,
        'exitIds[0] equals technician id',
        s1?.exitIds.length ? s1.exitIds[0] === s1.techId : undefined,
      );
      number('L1-14', 'admitted garage refuge residents', s1?.house?.ids.length, 6, Infinity);
      break;
    }
    case 'L2': {
      const tickOf = (type: string) => observation.ledger.find(event => event.type === type)?.tick;
      const alarm = tickOf('l2.alarm'),
        departed = tickOf('l2.truckDeparted'),
        arrived = tickOf('l2.truckArrived'),
        exit = tickOf('l2.crewExit'),
        atDoors = tickOf('l2.firefightersAtDoors'),
        opened = tickOf('l2.doorsOpen');
      if (!competent) {
        const contact = observation.l2Contact;
        add(
          'L2-07',
          'stationary first player attack from actual doors-open clock',
          contact,
          'first attack ≤15 s',
          contact.firstAttackSeconds !== null ? contact.firstAttackSeconds <= 15 : contact.ticks >= 900 ? false : undefined,
        );
        number(
          'L2-07',
          'stationary player windups/min after doors open',
          contact.ticks >= 20 * 60 ? (contact.playerAttacks * 3600) / contact.ticks : null,
          4,
          Infinity,
        );
      }
      number('L2-01', 'first alarm level clock (before any checkpoint rebasing)', alarm ? alarm / 60 : null, 20, 30);
      number('L2-01', 'bench civilian identity count', initial.mission.l2?.benchIds.length, 4, 4);
      add(
        'L2-01',
        'pre-alarm combat/infected census',
        observation.calm,
        'zero infected; zero combat events',
        observation.calm.ticks ? observation.calm.maxAlive === 0 && observation.calm.combatEvents === 0 : undefined,
      );
      number('L2-03', 'actual departure-to-arrival route time', arrived && departed ? (arrived - departed) / 60 : null, 15, 25);
      number(
        'L2-03',
        'crew-exit start after arrival (not all-seven exit completion)',
        exit && arrived ? (exit - arrived) / 60 : null,
        0,
        4,
      );
      add(
        'L2-04',
        'arrival/exit/doors event order',
        [arrived, exit, atDoors, opened],
        'arrival ≤crewExit ≤atDoors ≤doorsOpen; all observed',
        opened && arrived && exit && atDoors ? arrived <= exit && exit <= atDoors && atDoors <= opened : undefined,
      );
      number('L2-04', 'door forcing duration', opened && atDoors ? (opened - atDoors) / 60 : null, 4, 4);
      add(
        'L2-04',
        'nearest living infected before doors open',
        observation.l2BeforeDoors,
        'none within40 m',
        observation.l2BeforeDoors.samples
          ? observation.l2BeforeDoors.nearest === null || observation.l2BeforeDoors.nearest >= 40
          : undefined,
      );
      number('L2-05', 'prepared trapped civilian identities', initial.mission.l2?.trappedIds.length, low ? 20 : 30, low ? 20 : 30);
      number(
        'L2-05',
        'first release after doors open',
        observation.releaseFirstTick && opened ? (observation.releaseFirstTick - opened) / 60 : null,
        0,
        1,
      );
      number('L2-06', 'maximum admitted ambush identity ledger before retry thinning', observation.l2Maximum.ambush, 24, 24);
      if (competent) {
        number(
          'L2-12',
          'competent bridge player attack rate',
          phase(skilledTargets.l2Bridge.window)?.attacksPerMinute,
          skilledTargets.l2Bridge.perMinute.min,
          skilledTargets.l2Bridge.perMinute.max,
        );
        const route = observation.l2Route;
        const density = route && route.metres > 0 ? (route.encounterIds.length * 30) / route.metres : null;
        add(
          'L2-12',
          'visible infected encountered per30m of actual bridge route',
          { ...route, infectedPer30m: density },
          '≥1 distinct living admitted infected within15m with clear sight per30m walked; completed route, no deaths or discontinuities',
          route && density !== null && receipt.run?.completed && receipt.run.deaths === 0 && route.discontinuities === 0
            ? density >= 1
            : undefined,
        );
      }
      if (competent && receipt.run?.completed)
        number('L2-14', 'maximum admitted Elm cluster identities before retry thinning', observation.l2Maximum.cluster, 12, 16);
      number('L2-15', 'prepared checkpoint officers', s2?.officerIds.length, 4, Infinity);
      number('L2-15', 'prepared checkpoint civilians', s2?.lineIds.length, 8, Infinity);
      number('L2-15', 'gate delay after crossing', s2?.crossedAt && s2.gateClosedAt ? (s2.gateClosedAt - s2.crossedAt) / 60 : null, 0, 1.5);
      break;
    }
    case 'L3': {
      const destination = observation.markers.find(marker => marker.id === 'l3-zone');
      add(
        'L3-12',
        'native fixed army checkpoint marker coordinates',
        destination ?? null,
        'l3-zone remains fixed; HUD distance and route readability remain open',
        destination ? destination.maxDisplacement <= 1e-6 : undefined,
      );
      // Checkpoint restore rebases stored mission ticks. The first event ledger
      // retains the original level clock, including mortal high-tier retries.
      const handgun = observation.ledger.find(event => event.type === 'l3.handgun'),
        firstAttack = observation.ledger.find(event => event.type === 'l3.attack');
      number('L3-01', 'actual handgun pickup clock', handgun ? handgun.tick / 60 : null, 0, 40);
      number('L3-02', 'attack delay after handgun pickup', firstAttack && handgun ? (firstAttack.tick - handgun.tick) / 60 : null, 5, 5);
      number('L3-02', 'latest attack clock', firstAttack ? firstAttack.tick / 60 : null, 0, 40);
      const waves = threat?.waves.filter(wave => wave.key.startsWith('station-')) ?? [];
      for (let i = 0; i < 3; i++) {
        const wave = waves.find(w => w.key === `station-${i}`);
        number('L3-02', `wave ${i} actual admissions`, wave?.spawned, l3WaveCount(i, low), l3WaveCount(i, low));
      }
      const opening = waves.find(wave => wave.key === 'station-0');
      add(
        'L3-02',
        'opening wave visible within two seconds',
        opening ? { visible: opening.visibleWithinTwoSeconds, expected: opening.expected } : null,
        'at least 25% of the opening wave in frame within two seconds',
        opening && opening.expected !== null ? opening.visibleWithinTwoSeconds >= Math.ceil(opening.expected / 4) : undefined,
      );
      if (competent)
        for (let i = 0; i < 3; i++) {
          const admitted = s3?.waves.filter(wave => wave.wave === i && wave.id > 0) ?? [];
          const total = l3WaveCount(i, low),
            police = admitted.filter(wave => wave.dir === 'station').length;
          add(
            'L3-02',
            `wave ${i} admitted station-door share`,
            { admitted: admitted.length, police, percent: admitted.length ? (police * 100) / admitted.length : null },
            `20% (rounded) of the full ${total}-infected wave emerges from the station door`,
            // 20 % of a halved wave (PO 2026-11-29: 8/13/18) is not a whole number; the station door takes the rounded share.
            receipt.run?.completed && admitted.length === total ? police === Math.round(total * 0.2) : undefined,
          );
        }
      if (!competent) {
        number(
          'L3-04',
          'fallback within sixty seconds without player fire',
          s3?.fallbackAt && s3.attackAt ? (s3.fallbackAt - s3.attackAt) / 60 : null,
          0,
          60,
        );
        number('L3-04', 'same-id turned officer ledger', s3?.turnedOfficers.length, 1, Infinity);
      }
      const squad = threat?.l3Squad;
      if (competent) {
        number('L3-06', 'initial squad count', squad?.initial, 3, 4);
        const army = receipt.l3Army;
        add(
          'L3-06',
          'squad remaining at army arrival (seeds 1–3)',
          army ?? { seed1: squad?.army ?? null },
          '≥2 at the army line (PO 2026-11-07): ≥2 valid seeds, ≥2 of them ≥2',
          army?.pass,
        );
        add(
          'L3-06',
          'logged squad-loss causes',
          squad?.losses ?? null,
          'each loss bite, kill, or separation',
          squad ? squad.losses.every(loss => ['bite', 'kill', 'separated'].includes(loss.cause)) : undefined,
        );
        // The historical clause name counts infected windups against the courier.
        // Ceiling raised 2026-11-19 from 25 to 40 after the PO's 11-08/09/12 threat decisions (s166/s171).
        const attackVote = l3SeedVerdict(
          (receipt.l3Army?.seeds ?? []).map(seed => ({
            seed: seed.seed,
            valid: seed.valid && seed.attacksPerMinute != null,
            pass:
              seed.attacksPerMinute == null
                ? null
                : seed.attacksPerMinute >= skilledTargets.l3Checkpoint.perMinute.min &&
                  seed.attacksPerMinute <= skilledTargets.l3Checkpoint.perMinute.max,
          })),
        );
        add(
          'L3-11',
          'competent player attack rate on checkpoint route',
          {
            seeds: receipt.l3Army?.seeds.map(seed => ({ seed: seed.seed, attacksPerMinute: seed.attacksPerMinute ?? null })),
            vote: `${attackVote.within}/${attackVote.measured}`,
          },
          `${skilledTargets.l3Checkpoint.perMinute.min}–${skilledTargets.l3Checkpoint.perMinute.max} infected attacks against player/min; 2 of 3 valid seeds pass`,
          attackVote.pass,
        );
      }
      number('L3-11', 'all-street medkit census (per-street split still open)', initial.mission.l3?.medkitIds.length, 7, Infinity);
      number('L3-14', 'actual army soldier identities', s3?.soldierIds.length, 8, Infinity);
      break;
    }
    case 'L4': {
      const turn = observation.ledger.find(event => event.type === 'l4.firstTurn');
      const beats = ['line-1', 'nests', 'armor'].map(beat =>
        observation.ledger.find(event => event.type === 'l4.beat' && event.beat === beat),
      );
      // L4 retries preserve the battle clock. Admit that timeline only when its
      // source event, final clocks and unique line breaks agree.
      const oneTimeline =
        !!turn &&
        observation.ledger.filter(event => event.type === 'l4.firstTurn').length === 1 &&
        [s4?.gunAt, s4?.turnAt, s4?.warAt].every(tick => tick === turn.tick) &&
        ['line-1', 'nests', 'armor'].every(
          (id, i) =>
            observation.ledger.filter(event => event.type === 'l4.beat' && event.beat === id).length === 1 &&
            s4?.director.lines.find(line => line.id === id)?.brokeAt === beats[i]?.tick,
        );
      if (competent && oneTimeline) {
        for (let i = 0; i < beats.length; i++)
          number(
            'L4-09',
            `${['line1', 'nests', 'armor'][i]} actual beat after first turn`,
            turn && beats[i] ? (beats[i]!.tick - turn.tick) / 60 : null,
            [50, 110, 170][i],
            [62, 124, 182][i],
          );
        number(
          'L4-09',
          'fallback after third line break',
          s4?.director.fallBackAt && beats[2] ? (s4.director.fallBackAt - beats[2].tick) / 60 : null,
          8,
          8,
        );
      }
      if (competent && receipt.run?.deaths === 0) {
        const descended = observation.ledger.find(event => event.type === 'l4.descended'),
          barred = observation.ledger.find(event => event.type === 'l4.doorBarred');
        add(
          'L4-16',
          'entry-to-bar interval including bot approach/input latency',
          descended && barred ? (barred.tick - descended.tick) / 60 : null,
          'bar interaction1s; entry interval cannot isolate interaction duration',
          undefined,
        );
        number(
          'L4-16',
          'native post-bar battle observation interval (audibility remains open)',
          s4?.doneAt && s4.barredAt ? (s4.doneAt - s4.barredAt) / 60 : null,
          6,
          Infinity,
        );
      }
      number('L4-01', 'convoy vehicle identities', initial.mission.l4?.convoyIds.length, 5, 5);
      number('L4-01', 'convoy duration', s4?.arrivedAt ? (s4.arrivedAt - s4.rideAt) / 60 : null, 20, 35);
      add(
        'L4-02',
        'pre-pickup combat and living infected',
        observation.calm,
        'zero infected; zero combat events',
        observation.calm.ticks ? observation.calm.maxAlive === 0 && observation.calm.combatEvents === 0 : undefined,
      );
      number('L4-03', 'war starts on MG pickup tick', s4?.warAt && s4.gunAt ? s4.warAt - s4.gunAt : null, 0, 0);
      const scale = observation.l4Scale;
      number('L4-04', 'soldiers at turn', scale?.turn?.soldiers.length, 18, 22); // PO 2026-11-30: tiers share gameplay
      number('L4-04', 'civilian census at turn excluding soldiers', scale?.turn?.civilians.length, 60, 70);
      // HIGH caps raised 2026-11-19 to the 2026-11-14 alarm-horde decision (160 infected +
      // reservations / 230 characters, batch 99); LOW keeps its 80/120 perf budget (s167/s171).
      number('L4-04', 'war-phase concurrent infected cap', observation.phasePeaks.war?.alive, 0, 55); // PO 2026-11-30: -33 % living, one cap for both tiers (l4.war.caps)
      number('L4-04', 'war-phase concurrent character cap', observation.phasePeaks.war?.characters, 0, 145);
      add(
        'L4-04',
        'every war tick observed from turn through line break',
        scale
          ? { ticks: scale.ticks, firstTick: scale.firstTick, lastTick: scale.lastTick, turnAt: s4?.turnAt, lineBreakAt: s4?.lineBreakAt }
          : null,
        'one contiguous observation per simulation tick from turn through the tick before collapse',
        scale?.turn && s4?.lineBreakAt
          ? scale.firstTick === s4.turnAt && scale.lastTick === s4.lineBreakAt - 1 && scale.ticks === s4.lineBreakAt - s4.turnAt
            ? true
            : undefined
          : undefined,
      );
      number(
        'L4-04',
        'actual armed civilian share at turn',
        scale?.turn?.civilians.length ? scale.turn.armed.length / scale.turn.civilians.length : null,
        0.4,
        1,
      );
      number('L4-04', 'war living infected plus reserved slots and pending turns', scale?.ticks ? scale.peakSlots?.total : null, 0, 55);
      number('L4-04', 'war living character identity census', scale?.ticks ? scale.peakCharacters?.ids.length : null, 0, 145);
      if (receipt.highHold) {
        const h = receipt.highHold;
        number('L4-05', 'distinct arrival street edges', h.arrivalEdges.length, l4HoldTargets.edges.min, Infinity);
        add(
          'L4-05',
          'separated directions and group limit',
          h,
          `≥${l4HoldTargets.edges.min} directions ≥${l4HoldTargets.edges.separationDeg}° apart; ≤${l4HoldTargets.edges.maxGroup} at one source/tick`,
          h.threeDirectionsAtLeast60Degrees && h.maxGroupAtOneSourcePerTick <= l4HoldTargets.edges.maxGroup,
        );
        number(
          'L4-06',
          'first physical breach level clock',
          h.firstBreachLevelSeconds,
          l4HoldTargets.breach.levelSeconds.min,
          l4HoldTargets.breach.levelSeconds.max,
        );
        number('L4-06', 'living infected at first breach', h.aliveAtFirstBreach, l4HoldTargets.breach.aliveAtBreach, Infinity);
        number(
          'L4-06',
          'sustained plaza living minimum after +45 s',
          h.holdComplete && h.samplesAfter45Seconds ? h.minPlazaAliveAfter45Seconds : null,
          l4HoldTargets.breach.plazaAliveAfter45,
          Infinity,
        );
      }
      number('L4-08', 'actual Alpha identity count', s4?.alphaIds.length, 5, 5); // PO 2026-11-30: 8/6 -> 5 on both tiers
      number('L4-10', 'HMG firing sources', s4 ? Object.keys(s4.hmgLastAt).length : null, 2, Infinity);
      if (competent && receipt.run?.completed) {
        number('L4-14', 'live fire count at end of route', s4?.fires, 4, Infinity);
        number('L4-14', 'shattered window ledger at end of route', s4?.glass.length, 10, Infinity);
        add(
          'L4-14',
          'legacy scorch controller field (not maintained as renderer decal census)',
          s4?.scorch,
          'actual scorch decals≥6; renderer census required',
          undefined,
        );
      }
      break;
    }
    case 'L5': {
      number('L5-03', 'initial placed infected identities', initial.mission.l5?.infectedIds.length, low ? 60 : 90, Infinity);
      number(
        'L5-04',
        'live initial Alpha identities',
        initial.census.filter(e => e.infected && e.archetype === 'infected.alpha' && e.hp > 0).length,
        2,
        Infinity,
      );
      if (competent) {
        const route = observation.l5SearchRoute;
        number(
          'L5-05',
          'competent route visible infected encounters per40m',
          receipt.run?.completed && route?.ticks && route.metres > 0 && !route.discontinuities
            ? (route.encounters.length * 40) / route.metres
            : null,
          1,
          Infinity,
        );
        const formation = observation.l5Formation ?? [];
        const measured = formation.filter(row => row.calmTicks > 0);
        add(
          'L5-08',
          'non-combat follower share within8m',
          formation,
          'each living follower within8m for at least80percent of calm ticks',
          measured.some(row => row.within8Ticks / row.calmTicks < 0.8)
            ? false
            : receipt.run?.completed && measured.length === 5
              ? true
              : undefined,
        );
        add(
          'L5-08',
          'calm straight-walk follower distance tolerance',
          formation,
          'at least95% of calm straight-walk ticks 2–5m behind; no out-of-band run longer than2s',
          receipt.run?.completed &&
            measured.length === 5 &&
            measured.every(row => row.straightTicks > 0 && row.inBandStraightTicks / row.straightTicks >= 0.95 && row.maxBadRun <= 120)
            ? true
            : measured.some(row => row.straightTicks > 0 && (row.inBandStraightTicks / row.straightTicks < 0.95 || row.maxBadRun > 120))
              ? false
              : undefined,
        );
      }
      if (competent) number('L5-09', 'native complete rescued result', state.result?.rescued, 4, 5);
      number('L5-12', 'station occupant identities', s5?.stationIds.length, 20, 30);
      if (s5?.gloom !== undefined) number('L5-14', 'sun intensity state multiplier at metro/end', s5.gloom, 0, 0.7);
      break;
    }
    case 'L6': {
      number('L6-01', 'initial shelter occupant identities', initial.mission.l6?.survivors.length, 24, 29);
      add(
        'L6-01',
        'initial shelter roster full health',
        initial.census
          .filter(e => initial.mission.l6?.survivors.some(survivor => survivor.id === e.id))
          .map(e => ({ id: e.id, hp: e.hp, maxHp: e.maxHp })),
        'every resident starts full health',
        initial.mission.l6?.survivors.length
          ? initial.mission.l6.survivors.every(survivor => {
              const entity = initial.census.find(e => e.id === survivor.id);
              return !!entity && entity.hp === entity.maxHp;
            })
          : undefined,
      );
      number('L6-02', 'new weapon pickup census', initial.census.filter(e => e.pickup && 'actionId' in e.pickup).length, 0, 0);
      // Use the committed breach event: checkpoint restore shifts future mission
      // timers, so the final scheduled deadline can be later than the actual breach.
      const breach1 = observation.ledger.find(event => event.type === 'l6.breach1');
      const breach2 = observation.ledger.find(event => event.type === 'l6.breach2');
      const bang = observation.ledger.find(event => event.type === 'l6.bang' && event.breach === 1);
      number('L6-03', 'first breach level clock', breach1 ? breach1.tick / 60 : null, 30, 40);
      number('L6-03', 'first breach bang lead', breach1 && bang ? (breach1.tick - bang.tick) / 60 : null, 1.5, Infinity);
      number(
        'L6-03',
        'actual first-wave spawn admissions (floor traversal still open)',
        s6?.spawnLog.filter(entry => entry.wave === 1).length,
        4,
        Infinity,
      );
      number('L6-04', 'second breach delay', breach1 && breach2 ? (breach2.tick - breach1.tick) / 60 : null, 20, 30);
      number('L6-04', 'second-wave admitted identities', s6?.spawnLog.filter(entry => entry.wave === 2).length, 5, Infinity);
      number(
        'L6-04',
        'second-wave source accesses',
        s6 ? new Set(s6.spawnLog.filter(entry => entry.wave === 2).map(entry => entry.door)).size : null,
        2,
        Infinity,
      );
      if (!competent)
        for (const name of ['l6.breach1', 'l6.breach2']) {
          const wave = threat?.waves.find(wave => wave.key === name);
          add(
            'L6-05',
            `stationary first attack after ${name}`,
            wave?.firstAttackSeconds ?? null,
            'player windup≤15s after this breach caption',
            wave?.firstAttackSeconds != null ? wave.firstAttackSeconds <= 15 : wave && wave.observedSeconds >= 15 ? false : undefined,
          );
        }
      if (competent) {
        add('L6-07', 'ordinary retreat route completion', receipt.run?.outcome, 'complete', receipt.run?.completed);
        number(
          'L6-07',
          'retreat player/group windups per minute',
          phase('step/retreat') ? phase('step/retreat')!.attacksPerMinute + phase('step/retreat')!.groupAttacksPerMinute : null,
          extraThreatWindows.L6![0].perMinute,
          Infinity,
        );
        number('L6-07', 'actual HP lost during retreat', observation.l6RetreatDamage, skilledTargets.l6Retreat.damageHp, Infinity);
        number(
          'L6-07',
          'retreat concurrent infected cap',
          observation.phasePeaks.retreat?.alive,
          0,
          skilledTargets.l6Retreat.concurrentCap[receipt.tier],
        );
        const result = state.result;
        add(
          'L6-12',
          'result roster accounting',
          result ? { in: result.survivorsIn, out: result.rescued, lost: result.survivorsLost } : null,
          'in = out + lost',
          result?.survivorsIn !== undefined && result.survivorsLost !== undefined
            ? result.survivorsIn === result.rescued + result.survivorsLost
            : undefined,
        );
      }
      break;
    }
    case 'L7': {
      const corridorPath = 'docs/reports/fix55-c/L7-corridor.json';
      if (competent && existsSync(corridorPath)) {
        const proof = JSON.parse(readFileSync(corridorPath, 'utf8')) as {
          sourceHash: string;
          observerHash: string;
          toolSha256: string;
          rows: {
            tier: string;
            controlIdentical: boolean;
            nativeStateHash: string;
            initial: { id: number; archetype: string; hp: number; hidden?: boolean; pending?: boolean }[];
            crossings: unknown[];
          }[];
        };
        const row = proof.rows.find(row => row.tier === receipt.tier);
        if (
          proof.sourceHash === receipt.sourceHash &&
          proof.observerHash === receipt.observerHash &&
          proof.toolSha256 === createHash('sha256').update(readFileSync('tools/qa/accept/fix55-l7-corridor.ts')).digest('hex') &&
          row?.controlIdentical &&
          row.nativeStateHash === receipt.nativeStateHash
        ) {
          const regulars = row.initial.filter(e => e.archetype === 'infected.runner'),
            alphas = row.initial.filter(e => e.archetype === 'infected.alpha');
          add(
            'L7-08',
            'initial live final-corridor cohort',
            { regulars, alphas },
            `at least${low ? 60 : 120} live regulars and2Alphas admitted before first tick`,
            regulars.length >= (low ? 60 : 120) && alphas.length >= 2 && row.initial.every(e => e.hp > 0 && !e.hidden && !e.pending),
            corridorPath,
          );
          add(
            'L7-08',
            'observed native survivor crossing prior rocket footprint',
            row.crossings,
            'living visible unboarded human beyondx=-68 within6m of an earlier actual rocket impact; zero observations remain inconclusive',
            row.crossings.length > 0 ? true : undefined,
            corridorPath,
          );
        }
      }

      const launcher = initial.census.find(
          entity => entity.pickup && 'actionId' in entity.pickup && entity.pickup.actionId === 'weapon.rocket-launcher',
        ),
        exit = initial.checkpoints.find(checkpoint => checkpoint.id === 'night-exit');
      number(
        'L7-01',
        'native launcher horizontal distance from night-exit checkpoint',
        launcher && exit ? Math.hypot(launcher.x - exit.position[0], launcher.z - exit.position[2]) : null,
        0,
        5,
      );
      // PO 2026-11-19 s190: L7 opens with axe/handgun/MG/rifle; its rocket pickup makes five selectable weapons.
      number(
        'L7-02',
        'selectable story weapons after native launcher pickup (PO 2026-11-19 s190 authored L7 start)',
        [...new Set([...(final.racks?.LEFT ?? []), ...(final.racks?.RIGHT ?? [])])].filter(id =>
          ['weapon.fire-axe', 'weapon.handgun', 'weapon.army-mg', 'weapon.assault-rifle', 'weapon.rocket-launcher'].includes(id),
        ).length,
        5,
        5,
      );
      if (competent) {
        const proofPath = 'docs/reports/fix51-verify/receipts/L7-arrival.json';
        const producerPath = 'docs/reports/fix51-r10c/L7-carried-save-provenance.json';
        if (existsSync(proofPath) && existsSync(producerPath)) {
          const proof = JSON.parse(readFileSync(proofPath, 'utf8')) as {
            sourceHash: string;
            observerHash: string;
            toolSha256: string;
            rows: {
              tier: string;
              expectedIds: number[];
              initial: { id: number; hp: number; max: number }[];
              idsMatch: boolean;
              allFullHealth: boolean;
              formationTicks: number;
              samples: number;
              minimumClearance: number;
              storyWeapons: string[];
              nativeStateHash: string;
              controlHash: string;
              controlIdentical: boolean;
            }[];
          };
          const producer = JSON.parse(readFileSync(producerPath, 'utf8')) as {
            sourceHash: string;
            toolSha256: string;
            rows: { tier: string; archiveSha256: string; roster: { id: number }[] }[];
          };
          const result = proof.rows.find(item => item.tier === receipt.tier),
            seed = producer.rows.find(item => item.tier === receipt.tier);
          const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
          const fresh =
            proof.sourceHash === receipt.sourceHash &&
            proof.observerHash === receipt.observerHash &&
            proof.toolSha256 === sha('tools/qa/accept/l7-arrival-r10.ts') &&
            producer.sourceHash === receipt.sourceHash &&
            producer.toolSha256 === sha('tools/qa/accept/l7-carried-save-r10.ts') &&
            seed?.archiveSha256 === sha(`docs/reports/fix51-r10c/L7-${receipt.tier}-carried-save.json.gz`) &&
            result?.nativeStateHash === result?.controlHash &&
            result?.controlIdentical;
          if (fresh && result && seed)
            add(
              'L7-02',
              'actual L6 carried identities full-health formation and arsenal',
              result,
              'exact nonempty L6 roster; full HP; every first-ten-second relative segment clears actual body radii; six story weapons; control identical',
              result.initial.length > 0 &&
                result.idsMatch &&
                result.allFullHealth &&
                JSON.stringify(result.expectedIds) === JSON.stringify(seed.roster.map(actor => actor.id).sort((a, b) => a - b)) &&
                result.formationTicks === 600 &&
                result.samples > 0 &&
                result.minimumClearance >= 0 &&
                result.storyWeapons.length === 6,
              proofPath,
            );
        }
      }
      if (competent && receipt.run?.completed) {
        // The runner prepares L7's resident encounters before beforeBegin installs
        // the spawn observer. Its initial census and later birth transactions are
        // disjoint: l7.started is still false in this first-tick snapshot.
        const residents = (archetype: string) => initial.census.filter(e => e.infected && e.hp > 0 && e.archetype === archetype).length;
        number(
          'L7-04',
          'actual resident and later regular admissions',
          residents('infected.runner') + (observation.births['infected.runner'] ?? 0),
          low ? 280 : 560,
          Infinity,
        );
        number(
          'L7-04',
          'actual resident and later Alpha admissions',
          residents('infected.alpha') + (observation.births['infected.alpha'] ?? 0),
          14,
          14,
        );
      }
      number('L7-04', 'concurrent cap', observation.peakAlive, 0, low ? globalTargets.infectedPeak.low : globalTargets.infectedPeak.high);
      if (competent) {
        const ids = new Set(
          observation.markerChanges.filter(change => change.step.includes('corridor') && change.marker).map(change => change.marker),
        );
        add('L7-07', 'corridor marker identity changes', [...ids], 'one fixed corridor destination', ids.size ? ids.size === 1 : undefined);
        const counterPath = 'docs/reports/fix51-verify/receipts/L7-counter.json';
        if (existsSync(counterPath)) {
          const proof = JSON.parse(readFileSync(counterPath, 'utf8')) as {
            sourceHash: string;
            observerHash: string;
            toolSha256: string;
            rows: {
              tier: string;
              samples: number;
              mismatches: number;
              movingMarkers: number;
              nativeStateHash: string;
              controlIdentical: boolean;
            }[];
          };
          const result = proof.rows.find(item => item.tier === receipt.tier);
          const hash = createHash('sha256').update(readFileSync('tools/qa/accept/l7-counter-r10.ts')).digest('hex');
          const fresh =
            proof.sourceHash === receipt.sourceHash &&
            proof.observerHash === receipt.observerHash &&
            proof.toolSha256 === hash &&
            result?.nativeStateHash === receipt.nativeStateHash &&
            result.controlIdentical;
          if (fresh && result)
            add(
              'L7-07',
              'every corridor HUD counter matches independent live roster census',
              result,
              'nonempty sample; zero count mismatches and zero moving marker ticks',
              result.samples > 0 ? result.mismatches === 0 && result.movingMarkers === 0 : undefined,
              counterPath,
            );
        }
        const board = final.departure?.boarded ?? [],
          roster = final.l7?.roster.filter(entry => entry.status === 'following') ?? [];
        add(
          'L7-10',
          'every living roster identity boarded',
          { alive: roster.map(entry => entry.id), boarded: board },
          'all living followers are in boarded ledger',
          final.departure?.phase === 'done' ? roster.every(entry => board.includes(entry.id)) : undefined,
        );
      }
      break;
    }
    case 'L8': {
      number(
        'L8-01',
        'observed route weapon pickup transactions',
        observation.pickups.filter(pickup => pickup.item?.startsWith('weapon.')).length,
        0,
        0,
      );
      number('L8-01', 'new weapon pickup census', initial.census.filter(e => e.pickup && 'actionId' in e.pickup).length, 0, 0);
      const zoo = final.l8;
      // The breach waits for Nadia's guided tour (target changed 2026-11-19, s168/s171): the calm
      // runs to max(3600 ticks, tour arrival + 900 ticks) and keeps its marker on every tick.
      // PO 2026-11-26 ("Just skip these non-sense first 2 minutes"): no guided tour; the breach fires 20 s after arrival (PO approved 2026-11-27).
      const expectedBreachTicks = 1200;
      add(
        'L8-02',
        'native calm marker and infected attack event state (HUD text requires browser)',
        { ...observation.calm, expectedBreachTicks: zoo ? expectedBreachTicks : null },
        'calm of max(3600 ticks, guided-tour arrival + 900 ticks) ±1 (the breach waits for the tour, never before 60 s); destination marker present on every observable calm tick; zero combat events; zero infected',
        !!zoo?.breachedAt &&
          Math.abs(observation.calm.ticks - expectedBreachTicks) <= 1 &&
          observation.calm.markerTicks === observation.calm.ticks &&
          observation.calm.combatEvents === 0 &&
          observation.calm.maxAlive === 0,
      );
      const markerChanges = observation.markerChanges as { tick: number; step: string; marker: string | null }[];
      const tour = markerChanges.find(change => change.marker === 'l8-route');
      // Checker fix (PO 11-30 lane, receipt test-results/accept-lane3 high complete): a courier death later in the run restores the
      // breach checkpoint and shifts the final zoo.breachedAt by the restore delta (1200 -> 2044 after one death), while the marker
      // changes keep their original ticks. The breach tick on the marker timeline is the first escape-step change.
      const breachTick = markerChanges.find(change => change.step === 'escape')?.tick ?? zoo?.breachedAt ?? 0;
      const hold = markerChanges.find(
        change =>
          !!zoo?.breachedAt &&
          change.tick >= breachTick &&
          change.tick < breachTick + 1800 + (zoo?.protectAway ?? 0) &&
          change.marker === null,
      );
      const apc = markerChanges.find(change => change.step === 'escape' && change.marker === 'exit');
      const noEarlyExit = markerChanges.every(change => change.marker !== 'exit' || change.step === 'escape' || change.step === 'depart');
      add(
        'L8-02',
        'guided-tour marker, markerless protect hold, then APC route',
        { tour, hold, apc, noEarlyExit },
        'l8-route marker follows Nadia from the first observable tick; markerless protect hold for the 30 s (plus away pauses) after the breach; exit marker only in the escape step after the hold and the plaza rendezvous (complete policy)',
        !!tour && tour.tick <= 1 && !!hold && noEarlyExit && (!competent || (!!apc && apc.tick >= (zoo?.breachedAt ?? 0) + 1800)),
      );
      number(
        'L8-03',
        'initial human civilians excluding soldiers and animals',
        initial.census.filter(e => e.civilian && !e.animal && e.role !== 'soldier').length,
        20,
        Infinity,
      );
      number('L8-03', 'initial soldiers', initial.census.filter(e => e.role === 'soldier').length, 6, Infinity);
      number('L8-03', 'initial zoo animals', initial.census.filter(e => e.animal).length, 8, Infinity);
      // Species 5 → 7 on 2026-11-19 (s168/s171): the monkey/lioness arenas and the elephant boss;
      // the zebra/flamingo minimums below stay unchanged.
      number('L8-03', 'initial animal species', new Set(initial.census.flatMap(e => (e.animal ? [e.animal] : []))).size, 7, 7);
      number('L8-03', 'initial zebras', initial.census.filter(e => e.animal === 'zebra').length, 2, Infinity);
      number('L8-03', 'initial flamingos', initial.census.filter(e => e.animal === 'flamingo').length, 3, Infinity);
      number(
        'L8-04',
        'breach active-sim clock',
        zoo?.breachedAt ? zoo.breachedAt - zoo.startedAt : null,
        expectedBreachTicks,
        expectedBreachTicks,
      );
      // PO 2026-11-21 ("they should come from the outer of the zoo"): breach waves enter through perimeter gates, not tunnels.
      number('L8-04', 'distinct tunnel outlets', (zoo?.outlets.length || zoo?.perimeterOutlets?.length) ?? 0, 3, Infinity);
      // 0–3 route-region Alphas (2026-11-19, s168/s171): the six animal arenas carry the outbreak.
      if (competent && receipt.run?.completed) number('L8-05', 'actual admitted Alphas over observed route', zoo?.alphas, 0, 3);
      number('L8-05', 'concurrent cap', observation.peakAlive, 0, low ? globalTargets.infectedPeak.low : globalTargets.infectedPeak.high);
      const enclosurePath = 'docs/reports/fix55-c/L8-enclosure-paths.json';
      if (competent && existsSync(enclosurePath)) {
        const proof = JSON.parse(readFileSync(enclosurePath, 'utf8')) as L8PathProof;
        const row = proof.rows.find(row => row.tier === receipt.tier);
        if (
          proof.sourceHash === receipt.sourceHash &&
          proof.observerHash === receipt.observerHash &&
          proof.toolSha256 === createHash('sha256').update(readFileSync('tools/qa/accept/fix55-l8-paths.ts')).digest('hex') &&
          row
        ) {
          const pass =
            row.clearanceRadius === 1.25 &&
            ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].every(species => {
              const enclosure = row.enclosures.find(enclosure => enclosure.species === species);
              return (
                enclosure &&
                ['north', 'south'].every(direction =>
                  enclosure.gates.some(
                    gate =>
                      gate.direction === direction &&
                      gate.endpoints &&
                      gate.crossing &&
                      gate.interiorMetres !== null &&
                      gate.escapeMetres !== null &&
                      gate.negativeBlocked,
                  ),
                )
              );
            });
          add(
            'L8-07',
            'two independent body-clear enclosure exits at2.5m width',
            row,
            'all five enclosures have north/south interior paths, explicit gate crossings, and external paths to APC;1.25m clearance; gate-blocking negative controls',
            pass,
            enclosurePath,
          );
        }
      }
      const outbreakProofPath = 'docs/reports/fix55-c/L8-05-native.json';
      if (existsSync(outbreakProofPath)) {
        const proof = JSON.parse(readFileSync(outbreakProofPath, 'utf8')) as {
          sourceHash: string;
          observerHash: string;
          toolSha256: string;
          rows: {
            tier: string;
            policy: string;
            nativeStateHash: string;
            controlIdentical: boolean;
            hits: { victimClass: string }[];
            initial: { victimClass: string }[];
            arrivals: { outlet: number; tick: number; observedTick: number; alpha: boolean; inNativeCamera: boolean }[];
            markers: { tick: number; marker: string | null; anchor: { x: number; z: number } | null }[];
            finalBoarding: { carId: number; roster: { id: number; hp: number; infected: boolean; passengerOf: number | null }[] };
            turns: {
              id: number;
              endTick: number | null;
              seconds: number | null;
              initial?: { species: string | null };
              finalArchetype: string | null;
            }[];
          }[];
        };
        const result = proof.rows.find(row => row.tier === receipt.tier && row.policy === receipt.policy);
        const toolSha256 = createHash('sha256').update(readFileSync('tools/qa/accept/fix53-l8-observer.ts')).digest('hex');
        if (
          proof.sourceHash === receipt.sourceHash &&
          proof.observerHash === receipt.observerHash &&
          proof.toolSha256 === toolSha256 &&
          result?.controlIdentical &&
          result.nativeStateHash === receipt.nativeStateHash
        ) {
          add(
            'L8-03',
            'initial zoo staff identities',
            result.initial.filter(actor => actor.victimClass === 'staff').length,
            'at least4 staff',
            result.initial.filter(actor => actor.victimClass === 'staff').length >= 4,
            outbreakProofPath,
          );
          const firstPacket = result.arrivals.filter(actor => !actor.alpha && actor.tick === zoo?.breachedAt);
          const outlets = [...new Set(firstPacket.map(actor => actor.outlet))];
          const starts = outlets.map(outlet =>
            Math.min(...firstPacket.filter(actor => actor.outlet === outlet).map(actor => actor.observedTick)),
          );
          add(
            'L8-04',
            'actual first packet per tunnel outlet',
            outlets.map(outlet => ({ outlet, count: firstPacket.filter(actor => actor.outlet === outlet).length })),
            `at least3 outlets, each ${low ? 3 : 6} initial infected`,
            outlets.length >= 3 && outlets.every(outlet => firstPacket.filter(actor => actor.outlet === outlet).length >= (low ? 3 : 6)),
            outbreakProofPath,
          );
          add(
            'L8-04',
            'first ordinary visible actor outlet start window',
            starts,
            'all first outlet actors visible within60ticks',
            starts.length >= 3 && Math.max(...starts) - Math.min(...starts) <= 60,
            outbreakProofPath,
          );
          const distances = (zoo?.outlets ?? []).flatMap((outlet, i, all) =>
            all.slice(i + 1).map(other => Math.hypot(outlet.x - other.x, outlet.z - other.z)),
          );
          add(
            'L8-04',
            'actual tunnel outlet separation',
            distances,
            'at least3 outlets; every pair at least20m',
            distances.length >= 3 && distances.every(distance => distance >= 20),
          );
          if (competent && receipt.run?.completed) {
            const boarding = result.finalBoarding,
              living = boarding.roster.filter(actor => actor.hp > 0 && !actor.infected);
            add(
              'L8-09',
              'every living native group identity seated',
              living,
              'nonempty living group; each passengerOf is the departure APC',
              living.length > 0 && living.every(actor => actor.passengerOf === boarding.carId),
              outbreakProofPath,
            );
            const marked = result.markers.filter(marker => marker.marker === 'exit');
            add(
              'L8-07',
              'native escape marker remains fixed at APC',
              marked,
              'every nonempty marker is exit at the unchanged APC anchor',
              marked.length > 0 &&
                marked.every(
                  marker =>
                    marker.marker === 'exit' && marker.anchor?.x === marked[0].anchor?.x && marker.anchor?.z === marked[0].anchor?.z,
                ),
              outbreakProofPath,
            );
          }
          for (const kind of ['civilian', 'soldier', 'staff', 'animal']) {
            const hits = result.hits.filter(hit => hit.victimClass === kind);
            add(
              'L8-05',
              `actual infected hits on ${kind}`,
              hits,
              `at least one landed infected hit on ${kind} during the full observed outbreak`,
              hits.length > 0 ? true : undefined,
              outbreakProofPath,
            );
          }
          const bitePath = 'docs/reports/fix55-c/L8-bite-fixtures.json';
          if (competent && existsSync(bitePath)) {
            const bites = JSON.parse(readFileSync(bitePath, 'utf8')) as {
              sourceHash: string;
              toolSha256: string;
              rows: {
                tier: string;
                targets: { kind: string; id: number; species: string | null }[];
                hits: { kind: string; targetId: number; tick: number; successfulBite?: boolean }[];
                turns: { kind: string; id: number; start: number; seconds: number | null; archetype: string | null }[];
                peak: number;
                cap: number;
              }[];
            };
            const fixture = bites.rows.find(row => row.tier === receipt.tier);
            if (
              bites.sourceHash === receipt.sourceHash &&
              bites.toolSha256 === createHash('sha256').update(readFileSync('tools/qa/accept/fix55-l8-bites.ts')).digest('hex') &&
              fixture
            ) {
              const classes = ['civilian', 'soldier', 'staff', 'animal'].map(kind => ({
                kind,
                canonical: result.hits.filter(hit => hit.victimClass === kind).length,
                localFixture: fixture.hits.filter(hit =>
                  kind === 'animal' ? ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].includes(hit.kind) : hit.kind === kind,
                ).length,
              }));
              add(
                'L8-05',
                'unprotected local-threat victim class coverage',
                { classes, fixturePeak: fixture.peak, fixtureCap: fixture.cap },
                'landed damage or successful production outbreak.bite on civilian/soldier/staff/animal; NPCs unprotected and ordinary stats; canonical damage plus explicit local-threat capability fixtures',
                classes.every(row => row.canonical + row.localFixture > 0) && fixture.peak <= (low ? 100 : 200),
                bitePath,
              );
              const species = ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'];
              const turns = species.map(species => {
                const target = fixture.targets.find(target => target.kind === species),
                  turn = fixture.turns.find(turn => turn.id === target?.id);
                return { species, target, turn, bite: fixture.hits.find(hit => hit.targetId === target?.id && hit.successfulBite) };
              });
              add(
                'L8-05',
                'all five same-ID species convert after actual bites',
                turns,
                'all five actual healthy targets bitten, sameID/species,2.5–3.5s from first bite/stagger start; unchanged caps',
                turns.every(
                  row =>
                    row.target?.species === row.species &&
                    row.turn &&
                    row.bite &&
                    row.turn.start === row.bite.tick &&
                    row.turn.seconds !== null &&
                    row.turn.seconds >= 2.5 &&
                    row.turn.seconds <= 3.5 &&
                    row.turn.archetype === `infected.${row.species}`,
                ),
                bitePath,
              );
            }
          }
          const animals = result.turns.filter(turn => turn.initial?.species && turn.endTick !== null);
          add(
            'L8-05',
            'observed same-ID animal turn timing and species',
            animals,
            'observed completed turns retain species and ID;2.5–3.5s; empty coverage is inconclusive',
            animals.length
              ? animals.every(
                  turn =>
                    turn.seconds !== null &&
                    turn.seconds >= 2.5 &&
                    turn.seconds <= 3.5 &&
                    turn.finalArchetype === `infected.${turn.initial!.species}`,
                )
              : undefined,
            outbreakProofPath,
          );
        }
      }
      break;
    }
    case 'L9': {
      const hits = observation.ledger.filter(event => event.type === 'vehicle.durability-hit');
      const archetypes = new Map(observation.final.census.map(e => [e.id, e.archetype]));
      // PO 2026-11-11 billing (implemented 77747c73; target adopted 2026-11-19, s168/s171): ramming
      // ordinary infected is free; brute/armored/riot and bloated contacts cost 10, elephant 20;
      // stopped/surround hull attacks stay 10.
      add(
        'L9-04',
        'actual contact/attack durability transactions',
        hits,
        'PO 2026-11-11 (implemented 77747c73): moving regular contact 0; brute/armored/riot contact 10; elephant 20; bloated 10; stopped/surround attack 10; each clamped at zero',
        hits.length
          ? hits.every(event => {
              if (event.type !== 'vehicle.durability-hit' || event.source === 'obstacle') return true;
              const archetype = archetypes.get(event.targetId),
                heavy = ['infected.brute', 'infected.armored', 'infected.riot'].includes(archetype ?? '');
              const amount =
                event.source === 'attack'
                  ? 10
                  : archetype === 'infected.elephant'
                    ? 20
                    : archetype === 'infected.bloated' || heavy
                      ? 10
                      : 0;
              return event.after === Math.max(0, event.before - amount);
            })
          : undefined,
      );
      const signals = observation.ledger.filter(event => event.type === 'mission.signal');
      number(
        'L9-07',
        'crash impact count on ordinary route',
        signals.filter(event => event.type === 'mission.signal' && event.name === 'l9.crash-impact').length,
        1,
        1,
      );
      const wreckObjective = observation.ledger.find(event => event.type === 'objective.started' && event.id === 'reach-outskirts'),
        impact = signals.find(event => event.type === 'mission.signal' && event.name === 'l9.crash-impact');
      add(
        'L9-07',
        'wreck objective starts after crash impact',
        { objectiveTick: wreckObjective?.tick, impactTick: impact?.tick },
        'objectiveTick ≥ impactTick',
        wreckObjective && impact ? wreckObjective.tick >= impact.tick : undefined,
      );
      number('L9-09', 'detailed resident chunk peak', observation.maxDetailedChunks, 0, low ? 9 : 25);
      const driving = final.l9?.driving;
      const signalTick = (name: string) => signals.find(event => event.type === 'mission.signal' && event.name === `l9.${name}`)?.tick;
      if (competent && receipt.run?.completed) {
        add(
          'L9-14',
          'ordinary route activates native school-bus pursuit',
          { bus: driving?.busId, tick: signalTick('bus-chase') },
          'one existing bus enters pursuit; ram/spill/collision termination require separate coverage',
          !!driving?.busId && signalTick('bus-chase') !== undefined,
        );
        const evacuated = signals
          .filter(event => event.type === 'mission.signal' && event.name === 'l9.survivor-evacuated')
          .map(event => (event.type === 'mission.signal' ? event.actorId : undefined));
        add(
          'L9-15',
          'completed evacuation ledger matches actual truck arrival signals',
          { evacuated, ledger: driving?.evacuated, sam: driving?.samId, completeAt: signalTick('evacuation-complete') },
          'all ledger IDs have one truck arrival; companion excluded; visual transfer and late fence remain open',
          !!driving?.evacuationDone &&
            evacuated.length === driving.evacuated.length &&
            driving.evacuated.every(id => id !== driving.samId && evacuated.filter(other => other === id).length === 1),
        );
        const mega = signalTick('mega-boarded'),
          collapse = signalTick('bridge-collapse'),
          impact = signalTick('crash-impact');
        add(
          'L9-16',
          'Mega landing precedes deck collapse and impact',
          { mega, collapse, impact },
          'landing < collapse < impact; physical motion and span readability remain open',
          mega !== undefined && collapse !== undefined && impact !== undefined && mega < collapse && collapse < impact,
        );
        const weapons = [...new Set([...(final.racks?.LEFT ?? []), ...(final.racks?.RIGHT ?? [])])];
        // PO 2026-11-22 removed the crawl; l9.rise is the current clearance signal.
        add(
          'L9-17',
          'completed crossing retains only the axe in carried racks',
          { weapons, lostAt: signalTick('weapons-lost'), clearAt: signalTick('rise') },
          'exactly [axe], with loss before clearance; rendered rack and input causality remain open',
          weapons.length === 1 &&
            weapons[0] === 'weapon.fire-axe' &&
            (signalTick('weapons-lost') ?? Infinity) < (signalTick('rise') ?? -Infinity),
        );
      }
      add(
        'L9-13',
        'ordinary optional repair stays within its finite tick budget',
        driving?.repairTicks ?? null,
        '1..1200 held ticks; zero means the optional bay was skipped',
        driving?.repairTicks ? driving.repairTicks <= 1200 : undefined,
      );
      break;
    }
    case 'L10': {
      // PO 2026-11-08 replaces the old regional hordes, checkpoint weapons,
      // distant introduction and centered Mega ring. Never score those retired targets.
      const story = observation.l10Story;
      const first = observation.firstMinute;
      number('L10-01', 'first-minute regular infected peak', first.ticks >= 3599 ? first.regularPeak : null, 0, 8);
      number('L10-01', 'first-minute dog peak', first.ticks >= 3599 ? first.dogPeak : null, 0, 0);
      number('L10-01', 'first-minute ordinary Alpha peak', first.ticks >= 3599 ? first.alphaPeak : null, 0, 0);
      number('L10-02', 'Mega first widest-frame sighting', story?.firstMegaVisibleSeconds, 0, 180);
      // Close encounters "across the journey" need a player who travels it: scored on the complete route only (the row's required policy).
      number('L10-02', 'distinct route sections with close Mega encounters', competent ? story?.closeSections.length : null, 3, Infinity);
      add(
        'L10-03',
        'native story route reaches credits',
        receipt.run,
        'unprotected ordinary-input completion',
        competent ? !!receipt.run?.completed : undefined,
      );
      // PO 2026-11-29: the clock runs from level start to the cure release; the post-release epilogue (like the credits) is story, not route.
      number(
        'L10-03',
        'route duration near fifteen-minute target',
        competent && receipt.run?.completed ? (observation.release ? observation.release.tick / 60 : receipt.run.time) : null,
        600,
        1200,
      );
      number('L10-04', 'ordinary route concurrent bound', story?.outsideAssaultPeak, 0, 15);
      // PO 2026-11-30: "authored scares about every 60–120 s" — the longest empty stretch on the travelled route (complete policy).
      number('L10-04', 'longest gap between encounters on the complete route', competent ? story?.longestEncounterGap : null, 0, 120);
      add(
        'L10-04',
        'infected move before first widest-frame entry',
        story,
        'nonempty observed census; zero first-entry idle actors',
        story?.seen ? story.idleEntries.length === 0 : undefined,
      );
      add(
        'L10-09',
        'natural hangar handoff restores full selectable arsenal',
        story?.fullArsenal,
        'exactly the ten issued hangar weapons present in LEFT/RIGHT racks',
        competent && state.states['cure-installed'] ? story?.fullArsenal : undefined,
      );
      number('L10-07', 'continuous Mega maximum step', observation.maxMegaStep, 0, 1);
      const hold = phase('step/hold');
      if (hold && !competent) {
        number('L10-11', 'hold player windups per minute', hold.attacksPerMinute, 8, Infinity);
        number('L10-11', 'hold bounded-path reachable share', hold.boundedPaths?.minimumPercent, 90, 100);
      }
      // A moving competent player can clear arrivals before reaching the crowd
      // cap. Use the separately labelled survival-protected stationary policy for peak coverage.
      number(
        'L10-11',
        'bounded final assault crowd peak',
        !competent && state.states['charge-active'] ? story?.assaultPeak : null,
        1,
        low ? 14 : 22,
      );
      // Observer totals span retries; E32 resets the device counter on death.
      // Every eligible tick must still advance once, and a completed charge caps at 3600.
      const charge = observation.charge;
      add(
        'L10-10',
        'actual eligible charge ticks and increments',
        charge,
        'charge reaches3600; one increment per eligible tick across attempts; no invalid increment',
        charge.maximum < 3600
          ? undefined
          : charge.maximum === 3600 &&
              charge.eligibleTicks >= 3600 &&
              charge.incrementTicks === charge.eligibleTicks &&
              charge.invalidIncrements === 0,
      );
      add(
        'L10-13',
        'release transaction observed prerequisites',
        observation.release,
        'charge3600 + installed + Mega dead + player at console',
        observation.release
          ? observation.release.charge === 3600 &&
              observation.release.installed &&
              observation.release.dead &&
              observation.release.distance <= 2.5
          : undefined,
      );
      const front = state.cureFront;
      add(
        'L10-14',
        'native cure radius speed',
        front ? { elapsed: front.elapsed, radius: front.radius } : null,
        '10 m/s playable; accelerated journey montage',
        front && front.elapsed > 0 ? front.radius === cureRadius(front.elapsed) : undefined,
      );
      number(
        'L10-14',
        'release to title duration',
        state.counters['epilogue-ticks'] ? state.counters['epilogue-ticks'] / 60 : null,
        60,
        75,
      );
      break;
    }
  }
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
