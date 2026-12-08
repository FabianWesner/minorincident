import { checkpointTarget, streamTargets, targets } from './targets';
/** Owns focused army-line, wave and checkpoint acceptance evidence for this level. */
import type { LevelReceipt } from '../../../threat/verdict';
import type { CriterionPhase, Add } from '../../../threat/criteria';
import { firstAttackCriterion } from '../../../threat/criteria';
type Level = LevelReceipt | undefined;
import { seedVoteVerdict } from '../../targetPolicy';
import { armyLineMin } from './armyLine';
import { densityTarget, densityVerdict, segmentOneTarget, segmentOneVerdict } from './survivalVerdicts';
import { l3WaveCount } from '../../../../../src/levels/L3/data';
function waveRows(l3: Level, add: Add): void {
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
    `every cohort admitted within its ≤${streamTargets.streamSeconds} s stream`,
    waves &&
      waves.length === 3 &&
      waves.every(w => w.scheduledStreamSeconds <= streamTargets.streamSeconds && w.spawnedWithinEighteenSeconds === w.expected),
  );
  const opening = waves?.find(w => w.key === 'station-0');
  add(
    'L3-02 alarm frame',
    opening ? `${opening.visibleWithinTwoSeconds}/${opening.expected}` : 'not measured',
    `≥${streamTargets.visibleShareWithinTwoSeconds * 100}% of opening wave on screen within 2 s`,
    opening && opening.visibleWithinTwoSeconds >= Math.ceil(opening.expected! * streamTargets.visibleShareWithinTwoSeconds),
  );
  firstAttackCriterion(l3, targets.combat!, add);
}
function squadRows(l3: Level, add: Add): void {
  const squad = l3?.observation?.l3Squad;
  const army = l3?.l3Army;
  const mean = Array.isArray(l3?.tenRunEvidence) ? l3.tenRunEvidence.find(row => row.id === 'L3-06') : undefined;
  add(
    'L3-06 squad counts/losses',
    '—',
    `3–4 at fallback; mean ≥${armyLineMin} at army over complete seeds 1–10 (PO 2026-12-08); every loss a bite/kill/separation`,
    squad &&
      squad.initial !== null &&
      squad.initial >= 3 &&
      squad.initial <= 4 &&
      squad.losses.every(q => ['bite', 'kill', 'separated'].includes(q.cause))
      ? mean ? mean.pass : army?.pass
      : squad
        ? false
        : undefined,
    squad
      ? `${squad.initial} → army ${army ? army.seeds.map(q => `s${q.seed}:${q.valid ? q.army : 'invalid'}`).join('/') : 'not measured'} (mean ${mean ? mean.values.value.mean?.toFixed(2) ?? '—' : army?.mean?.toFixed(2) ?? '—'}, ${mean?.validRuns ?? army?.measured ?? 0} valid runs); ${squad.losses.map(q => q.cause).join(', ')}`
      : 'not measured',
  );
  const survival = l3?.l3SurvivalSeeds ?? [];
  const s1Vote = segmentOneVerdict(survival);
  add(
    'L3-07 squad hits and player damage',
    '—',
    segmentOneTarget,
    s1Vote.pass,
    `${s1Vote.within}/${s1Vote.measured} seeds pass (${survival.map(seed => `s${seed.seed}:${seed.s1?.officerHits ?? '—'} hits, ${seed.s1?.damage ?? '—'}HP`).join(', ')})`,
  );
  const densityVote = densityVerdict(survival);
  add(
    'L3-08 segment density and concurrent cap',
    '—',
    densityTarget,
    densityVote.pass,
    `${densityVote.within}/${densityVote.measured} seeds pass (${survival.map(seed => `s${seed.seed}:${seed.density.near30.join('/')}`).join(', ')})`,
  );
  const band = checkpointTarget.perMinute;
  const attackSeeds =
    army?.seeds.slice(0, 3).map(seed => ({
      seed: seed.seed,
      valid: seed.valid && seed.attacksPerMinute != null,
      pass: seed.attacksPerMinute == null ? null : seed.attacksPerMinute >= band.min && seed.attacksPerMinute <= band.max,
    })) ?? [];
  const attackVote = seedVoteVerdict(attackSeeds);
  const attackValues =
    army?.seeds.slice(0, 3)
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

export function focusedCriteria(phase: CriterionPhase, receipt: Level, add: Add): void {
  if (phase === 'opening') waveRows(receipt, add);
  if (phase === 'route') squadRows(receipt, add);
}
