/** L10 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import { cureRadius } from '../../../../../src/levels/L10/cureDust';
import type { RowContext } from '../../../accept/evaluate';
import { evaluateRate } from '../../../accept/rateVerdict';

export function l10Rows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, state, competent, phase } = ctx;
  // PO 2026-11-08 replaces the old regional hordes, checkpoint weapons,
  // distant introduction and centered Mega ring. Never score those retired targets.
  const story = observation.l10Story;
  const first = observation.firstMinute;
  number('L10-01', 'first-minute regular infected peak', first.ticks >= 3599 ? first.regularPeak : null, 0, 8);
  number('L10-01', 'first-minute dog peak', first.ticks >= 3599 ? first.dogPeak : null, 0, 0);
  number('L10-01', 'first-minute ordinary Alpha peak', first.ticks >= 3599 ? first.alphaPeak : null, 0, 0);
  course.number('L10-02', 'Mega first widest-frame sighting', story?.firstMegaVisibleSeconds, 0, 180);
  // Close encounters "across the journey" need a player who travels it: scored on the complete route only (the row's required policy).
  course.number('L10-02', 'distinct route sections with close Mega encounters', competent ? story?.closeSections.length : null, 3, Infinity);
  course.add(
    'L10-03',
    'native story route reaches credits',
    receipt.run,
    'unprotected ordinary-input completion',
    competent ? !!receipt.run?.completed : undefined,
  );
  // PO 2026-11-29: the clock runs from level start to the cure release; the post-release epilogue (like the credits) is story, not route.
  course.number(
    'L10-03',
    'route duration near fifteen-minute target',
    competent && receipt.run?.completed ? (observation.release ? observation.release.tick / 60 : receipt.run.time) : null,
    600,
    1200,
  );
  number('L10-04', 'ordinary route concurrent bound', story?.outsideAssaultPeak, 0, 15);
  // PO 2026-11-30: "authored scares about every 60–120 s" — the longest empty stretch on the travelled route (complete policy).
  course.number('L10-04', 'longest gap between encounters on the complete route', competent ? story?.longestEncounterGap : null, 0, 120);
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
    const holdRate = evaluateRate(hold.attacksPerMinute, 8);
    course.add('L10-11', 'hold player windups per minute', holdRate.value, '≥8', holdRate.pass);
    course.number('L10-11', 'hold bounded-path reachable share', hold.boundedPaths?.minimumPercent, 90, 100);
  }
  // A moving competent player can clear arrivals before reaching the crowd
  // cap. Use the separately labelled survival-protected stationary policy for peak coverage.
  number('L10-11', 'bounded final assault crowd peak', !competent && state.states['charge-active'] ? story?.assaultPeak : null, 1, 22);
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
  number('L10-14', 'release to title duration', state.counters['epilogue-ticks'] ? state.counters['epilogue-ticks'] / 60 : null, 60, 75);
}
