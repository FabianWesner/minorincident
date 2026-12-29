import { checkpointTarget } from './targets';
import { armyLineMin } from './armyLine';
/** L3 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import { seedVoteVerdict } from '../../targetPolicy';
import { l3WaveCount } from '../../../../../src/levels/L3/data';
import type { RowContext } from '../../../accept/evaluate';

export function l3Rows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, threat, initial, competent } = ctx;
  const s3 = ctx.state.l3;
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
  course.number('L3-01', 'actual handgun pickup clock', handgun ? handgun.tick / 60 : null, 0, 40);
  number('L3-02', 'attack delay after handgun pickup', firstAttack && handgun ? (firstAttack.tick - handgun.tick) / 60 : null, 5, 5);
  course.number('L3-02', 'latest attack clock', firstAttack ? firstAttack.tick / 60 : null, 0, 40);
  const waves = threat?.waves.filter(wave => wave.key.startsWith('station-')) ?? [];
  for (let i = 0; i < 3; i++) {
    const wave = waves.find(w => w.key === `station-${i}`);
    number('L3-02', `wave ${i} actual admissions`, wave?.spawned, l3WaveCount(i), l3WaveCount(i));
  }
  const opening = waves.find(wave => wave.key === 'station-0');
  course.add(
    'L3-02',
    'opening wave visible within two seconds',
    opening ? { visible: opening.visibleWithinTwoSeconds, expected: opening.expected } : null,
    'at least 25% of the opening wave in frame within two seconds',
    opening && opening.expected !== null ? opening.visibleWithinTwoSeconds >= Math.ceil(opening.expected / 4) : undefined,
  );
  if (competent)
    for (let i = 0; i < 3; i++) {
      const admitted = s3?.waves.filter(wave => wave.wave === i && wave.id > 0) ?? [];
      const total = l3WaveCount(i),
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
    course.number(
      'L3-04',
      'fallback within sixty seconds without player fire',
      s3?.fallbackAt && s3.attackAt ? (s3.fallbackAt - s3.attackAt) / 60 : null,
      0,
      60,
    );
    course.number('L3-04', 'same-id turned officer ledger', s3?.turnedOfficers.length, 1, Infinity);
  }
  const squad = threat?.l3Squad;
  if (competent) {
    number('L3-06', 'initial squad count', squad?.initial, 3, 4);
    const army = receipt.l3Army;
    add(
      'L3-06',
      'mean squad remaining at army arrival over complete seeds 1–10',
      army ? { vote: 'ten-run mean', ...army } : { seed1: squad?.army ?? null },
      `mean ≥${armyLineMin} at the army line; at least 8 valid runs (PO 2026-12-08; target unchanged)`,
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
    const attackArmy = receipt.l3ArmyThreeSeed ?? receipt.l3Army;
    const attackVote = seedVoteVerdict(
      (attackArmy?.seeds ?? []).slice(0, 3).map(seed => ({
        seed: seed.seed,
        valid: seed.valid && seed.attacksPerMinute != null,
        pass:
          seed.attacksPerMinute == null
            ? null
            : seed.attacksPerMinute >= checkpointTarget.perMinute.min && seed.attacksPerMinute <= checkpointTarget.perMinute.max,
      })),
    );
    add(
      'L3-11',
      'competent player attack rate on checkpoint route',
      {
        seeds: attackArmy?.seeds.slice(0, 3).map(seed => ({ seed: seed.seed, attacksPerMinute: seed.attacksPerMinute ?? null })),
        vote: `${attackVote.within}/${attackVote.measured}`,
      },
      `${checkpointTarget.perMinute.min}–${checkpointTarget.perMinute.max} infected attacks against player/min; 2 of 3 valid seeds pass`,
      attackVote.pass,
    );
  }
  number('L3-11', 'all-street medkit census (per-street split still open)', initial.mission.l3?.medkitIds.length, 7, Infinity);
  number('L3-14', 'actual army soldier identities', s3?.soldierIds.length, 8, Infinity);
}
