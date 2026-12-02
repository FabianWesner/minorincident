import type { LevelReceipt } from '../threat-audit';
import { l3SeedVerdict } from '../acceptance/levels/L3/seedVote';
import { l3WaveCount } from '../../../src/levels/L3/data';
import { combatTargets, l3Targets, l4HoldTargets, skilledTargets } from '../acceptance/targets';

export interface CriterionRow {
  id: string;
  passive: string;
  skilled: string;
  expected: string;
  verdict: 'PASS' | 'FAIL' | 'NOT MEASURED' | 'NEEDS CLARIFICATION';
}
/** Absolute acceptance checks; unresolved reference clocks stay explicit. */
type Add = (id: string, passive: string, expected: string, pass: boolean | undefined, skilled?: string) => void;
type Level = LevelReceipt | undefined;

/** L3-02 cohorts, stream and alarm frame; passive first attack for L3-03 and L4-07. */
function waveRows(l3: Level, l4: Level, add: Add): void {
  const waves = l3?.passiveObservation?.waves.filter(w => w.key.startsWith('station-'));
  const completedWaves = l3?.observation?.waves.filter(w => w.key.startsWith('station-'));
  add(
    'L3-02 cohorts',
    waves?.map(w => `${w.spawned}/${w.expected}`).join(', ') ?? 'not measured',
    `${[0, 1, 2].map(i => l3WaveCount(i)).join('/')} actual members`,
    waves &&
      waves.length === 3 &&
      waves.every(w => w.spawned === w.expected) &&
      completedWaves?.length === 3 &&
      completedWaves.every(w => w.spawned === w.expected),
    completedWaves?.map(w => `${w.spawned}/${w.expected}`).join(', ') ?? 'not measured',
  );
  add(
    'L3-02 stream',
    waves?.map(w => `${w.scheduledStreamSeconds.toFixed(2)} s scheduled; ${w.spawnedWithinEighteenSeconds} admitted`).join('; ') ??
      'not measured',
    `every cohort admitted within its ≤${l3Targets.streamSeconds} s stream`,
    waves &&
      waves.length === 3 &&
      waves.every(w => w.scheduledStreamSeconds <= l3Targets.streamSeconds && w.spawnedWithinEighteenSeconds === w.expected),
  );
  const opening = waves?.find(w => w.key === 'station-0');
  add(
    'L3-02 alarm frame',
    opening ? `${opening.visibleWithinTwoSeconds}/${opening.expected}` : 'not measured',
    `≥${l3Targets.visibleShareWithinTwoSeconds * 100}% of opening wave on screen within 2 s`,
    opening && opening.visibleWithinTwoSeconds >= Math.ceil(opening.expected! * l3Targets.visibleShareWithinTwoSeconds),
  );
  for (const [level, target] of [
    [l3, combatTargets.L3!],
    [l4, combatTargets.L4!],
  ] as const) {
    const id = `${target.id} first attack`,
      limit = target.firstAttackSeconds!;
    const row = level?.passiveObservation?.phases.find(p => p.key === target.window);
    add(
      id,
      row?.firstAttackSeconds === null || !row ? 'not measured' : `${row.firstAttackSeconds.toFixed(2)} s`,
      `≤${limit} s`,
      row && row.firstAttackSeconds !== null && row.firstAttackSeconds <= limit,
    );
  }
}

/** L3-06/07/08/11: squad line, survival and density votes over seeds 1–3. */
function squadRows(l3: Level, add: Add): void {
  const squad = l3?.observation?.l3Squad;
  const army = l3?.l3Army;
  add(
    'L3-06 squad counts/losses',
    '—',
    '3–4 at fallback; ≥2 at army (PO 2026-11-07; seeds 1–3: ≥2 valid, ≥2 of them ≥2); every loss a bite/kill/separation',
    squad &&
      squad.initial !== null &&
      squad.initial >= 3 &&
      squad.initial <= 4 &&
      squad.losses.every(q => ['bite', 'kill', 'separated'].includes(q.cause))
      ? army?.pass
      : squad
        ? false
        : undefined,
    squad
      ? `${squad.initial} → army ${army ? army.seeds.map(q => `s${q.seed}:${q.valid ? q.army : 'invalid'}`).join('/') : 'not measured'} (${army?.within ?? 0}/${army?.measured ?? 0} ≥2); ${squad.losses.map(q => q.cause).join(', ')}`
      : 'not measured',
  );
  const survival = l3?.l3SurvivalSeeds ?? [];
  const s1Vote = l3SeedVerdict(
    survival.map(seed => ({
      seed: seed.seed,
      valid: seed.valid && !!seed.s1?.completed,
      pass: seed.s1?.completed ? seed.s1.officerHits > 0 && seed.s1.damage < 100 : null,
    })),
  );
  add(
    'L3-07 squad hits and player damage',
    '—',
    'officer hits>0; player damage<100HP; 2 of 3 valid seeds pass',
    s1Vote.pass,
    `${s1Vote.within}/${s1Vote.measured} seeds pass (${survival.map(seed => `s${seed.seed}:${seed.s1?.officerHits ?? '—'} hits, ${seed.s1?.damage ?? '—'}HP`).join(', ')})`,
  );
  const densityVote = l3SeedVerdict(
    survival.map(seed => ({
      seed: seed.seed,
      valid: seed.valid,
      pass: seed.valid
        ? seed.density.near30[0] < seed.density.near30[1] &&
          seed.density.near30[1] < seed.density.near30[2] &&
          seed.density.maxConcurrent <= 100
        : null,
    })),
  );
  add(
    'L3-08 segment density and concurrent cap',
    '—',
    'medianS1<S2<S3;max≤100 low; 2 of 3 valid seeds pass',
    densityVote.pass,
    `${densityVote.within}/${densityVote.measured} seeds pass (${survival.map(seed => `s${seed.seed}:${seed.density.near30.join('/')}`).join(', ')})`,
  );
  const band = skilledTargets.l3Checkpoint.perMinute;
  const attackSeeds =
    army?.seeds.map(seed => ({
      seed: seed.seed,
      valid: seed.valid && seed.attacksPerMinute != null,
      pass: seed.attacksPerMinute == null ? null : seed.attacksPerMinute >= band.min && seed.attacksPerMinute <= band.max,
    })) ?? [];
  const attackVote = l3SeedVerdict(attackSeeds);
  const attackValues =
    army?.seeds
      .map(
        seed => `s${seed.seed}:${seed.valid && seed.attacksPerMinute != null ? seed.attacksPerMinute.toFixed(2) + '/min' : 'unmeasured'}`,
      )
      .join(', ') ?? 'not measured';
  add(
    'L3-11 native competent rate',
    '—',
    `${band.min}–${band.max} infected attacks against player/min; 2 of 3 valid seeds pass`,
    attackVote.pass,
    `${attackValues}; ${attackVote.within}/${attackVote.measured}`,
  );
}

/** L4-05/06: arrival directions and the HIGH hold census (LOW reported for information). */
function holdRows(l4: Level, add: Add): void {
  const hold = l4?.highHold,
    edges = l4HoldTargets.edges,
    breach = l4HoldTargets.breach;
  const lowHold = l4?.lowHold;
  const lowInfo = lowHold
    ? `LOW information (not gated): first breach ${lowHold.firstBreachLevelSeconds?.toFixed(2) ?? '—'} s / ${lowHold.aliveAtFirstBreach ?? '—'} alive; peak ${lowHold.peakAlive}; plaza minimum ${lowHold.minPlazaAliveAfter45Seconds ?? '—'}`
    : 'LOW information: not measured';
  add(
    'L4-05 directions/groups',
    hold
      ? `${hold.arrivalEdges.length} edges; ≥60°: ${hold.threeDirectionsAtLeast60Degrees}; max group ${hold.maxGroupAtOneSourcePerTick}`
      : 'not measured',
    `≥${edges.min} edges ≥${edges.separationDeg}° apart; groups ≤${edges.maxGroup} at each source`,
    hold &&
      hold.arrivalEdges.length >= edges.min &&
      hold.threeDirectionsAtLeast60Degrees &&
      hold.maxGroupAtOneSourcePerTick <= edges.maxGroup,
  );
  add(
    'L4-06 first breach',
    hold
      ? `${hold.firstBreachLevelSeconds?.toFixed(2)} s level / +${hold.firstBreachAfterTurnSeconds?.toFixed(2)} s alarm; ${hold.aliveAtFirstBreach} alive; ${lowInfo}`
      : `not measured; ${lowInfo}`,
    `HIGH: level clock ${breach.levelSeconds.min}–${breach.levelSeconds.max} s; ≥${breach.aliveAtBreach} alive at first breach`,
    hold &&
      hold.firstBreachLevelSeconds !== null &&
      hold.firstBreachLevelSeconds >= breach.levelSeconds.min &&
      hold.firstBreachLevelSeconds <= breach.levelSeconds.max &&
      hold.aliveAtFirstBreach !== null &&
      hold.aliveAtFirstBreach >= breach.aliveAtBreach,
  );
  add(
    'L4-06 sustained horde',
    hold
      ? `HIGH: minimum ${hold.minPlazaAliveAfter45Seconds}; ${hold.samplesAfter45Seconds} observations; line break ${hold.lineBreakAfterTurnSeconds?.toFixed(2)} s; ${lowInfo}`
      : `not measured; ${lowInfo}`,
    `HIGH: ≥${breach.plazaAliveAfter45} living in authored plaza from alarm +45 s through line break`,
    hold &&
      hold.holdComplete &&
      hold.samplesAfter45Seconds > 0 &&
      hold.minPlazaAliveAfter45Seconds !== null &&
      hold.minPlazaAliveAfter45Seconds >= breach.plazaAliveAfter45,
  );
}

export function focusedCriteria(levels: LevelReceipt[]): CriterionRow[] {
  const rows: CriterionRow[] = [];
  const add = (id: string, passive: string, expected: string, pass: boolean | undefined, skilled = '—') =>
    rows.push({ id, passive, skilled, expected, verdict: pass === undefined ? 'NOT MEASURED' : pass ? 'PASS' : 'FAIL' });
  const l3 = levels.find(r => r.level === 'L3'),
    l4 = levels.find(r => r.level === 'L4');
  waveRows(l3, l4, add);
  squadRows(l3, add);
  holdRows(l4, add);
  return rows;
}
