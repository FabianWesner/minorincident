import { holdTargets } from './targets';
/** L4 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import type { RowContext } from '../../../accept/evaluate';

export function l4Rows(ctx: RowContext): void {
  timelineRows(ctx);
  battleRows(ctx);
}
/** The war beats after the first turn and the cellar bar (complete policy). */
function timelineRows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, competent } = ctx;
  const s4 = ctx.state.l4;
  const turn = observation.ledger.find(event => event.type === 'l4.firstTurn');
  const beats = ['line-1', 'nests', 'armor'].map(beat => observation.ledger.find(event => event.type === 'l4.beat' && event.beat === beat));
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
      course.number(
        'L4-09',
        `${['line1', 'nests', 'armor'][i]} actual beat after first turn`,
        turn && beats[i] ? (beats[i]!.tick - turn.tick) / 60 : null,
        [50, 110, 170][i],
        [62, 124, 182][i],
      );
    course.number(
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
}
/** Convoy, calm, war scale, hold, Alphas and the end-of-route damage. */
function battleRows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, initial, competent } = ctx;
  const s4 = ctx.state.l4;
  number('L4-01', 'convoy vehicle identities', initial.mission.l4?.convoyIds.length, 5, 5);
  course.number('L4-01', 'convoy duration', s4?.arrivedAt ? (s4.arrivedAt - s4.rideAt) / 60 : null, 20, 35);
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
    course.number('L4-05', 'distinct arrival street edges', h.arrivalEdges.length, holdTargets.edges.min, Infinity);
    add(
      'L4-05',
      'separated directions and group limit',
      h,
      `≥${holdTargets.edges.min} directions ≥${holdTargets.edges.separationDeg}° apart; ≤${holdTargets.edges.maxGroup} at one source/tick`,
      h.threeDirectionsAtLeast60Degrees && h.maxGroupAtOneSourcePerTick <= holdTargets.edges.maxGroup,
    );
    course.number(
      'L4-06',
      'first physical breach level clock',
      h.firstBreachLevelSeconds,
      holdTargets.breach.levelSeconds.min,
      holdTargets.breach.levelSeconds.max,
    );
    course.number('L4-06', 'living infected at first breach', h.aliveAtFirstBreach, holdTargets.breach.aliveAtBreach, Infinity);
    course.number(
      'L4-06',
      'sustained plaza living minimum after +45 s',
      h.holdComplete && h.samplesAfter45Seconds ? h.minPlazaAliveAfter45Seconds : null,
      holdTargets.breach.plazaAliveAfter45,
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
}
