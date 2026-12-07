/** L5 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import type { RowContext } from '../../../accept/evaluate';

export function l5Rows(ctx: RowContext): void {
  const { course, receipt, number, observation, initial, state, competent } = ctx;
  const s5 = ctx.state.l5;
  number('L5-03', 'initial placed infected identities', initial.mission.l5?.infectedIds.length, 90, Infinity);
  number(
    'L5-04',
    'live initial Alpha identities',
    initial.census.filter(e => e.infected && e.archetype === 'infected.alpha' && e.hp > 0).length,
    2,
    Infinity,
  );
  if (competent) {
    const route = observation.l5SearchRoute;
    course.number(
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
    course.add(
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
    course.add(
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
  if (competent) course.number('L5-09', 'native complete rescued result', state.result?.rescued, 4, 5);
  number('L5-12', 'station occupant identities', s5?.stationIds.length, 20, 30);
  if (s5?.gloom !== undefined) number('L5-14', 'sun intensity state multiplier at metro/end', s5.gloom, 0, 0.7);
}
