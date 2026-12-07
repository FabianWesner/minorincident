import { bridgeWindow } from './targets';
/** L2 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import type { RowContext } from '../../../accept/evaluate';
import { evaluateRate } from '../../../accept/rateVerdict';

export function l2Rows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, initial, competent, phase } = ctx;
  const s2 = ctx.state.l2;
  const tickOf = (type: string) => observation.ledger.find(event => event.type === type)?.tick;
  const alarm = tickOf('l2.alarm'),
    departed = tickOf('l2.truckDeparted'),
    arrived = tickOf('l2.truckArrived'),
    exit = tickOf('l2.crewExit'),
    atDoors = tickOf('l2.firefightersAtDoors'),
    opened = tickOf('l2.doorsOpen');
  if (!competent) {
    const contact = observation.l2Contact;
    course.add(
      'L2-07',
      'stationary first player attack from actual doors-open clock',
      contact,
      'first attack ≤15 s',
      contact.firstAttackSeconds !== null ? contact.firstAttackSeconds <= 15 : contact.ticks >= 900 ? false : undefined,
    );
    course.number(
      'L2-07',
      'stationary player windups/min after doors open',
      contact.ticks >= 20 * 60 ? (contact.playerAttacks * 3600) / contact.ticks : null,
      4,
      Infinity,
    );
  }
  course.number('L2-01', 'first alarm level clock (before any checkpoint rebasing)', alarm ? alarm / 60 : null, 20, 30);
  number('L2-01', 'bench civilian identity count', initial.mission.l2?.benchIds.length, 4, 4);
  add(
    'L2-01',
    'pre-alarm combat/infected census',
    observation.calm,
    'zero infected; zero combat events',
    observation.calm.ticks ? observation.calm.maxAlive === 0 && observation.calm.combatEvents === 0 : undefined,
  );
  course.number('L2-03', 'actual departure-to-arrival route time', arrived && departed ? (arrived - departed) / 60 : null, 15, 25);
  course.number('L2-03', 'crew-exit start after arrival (not all-seven exit completion)', exit && arrived ? (exit - arrived) / 60 : null, 0, 4);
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
    observation.l2BeforeDoors.samples ? observation.l2BeforeDoors.nearest === null || observation.l2BeforeDoors.nearest >= 40 : undefined,
  );
  number('L2-05', 'prepared trapped civilian identities', initial.mission.l2?.trappedIds.length, 30, 30);
  course.number(
    'L2-05',
    'first release after doors open',
    observation.releaseFirstTick && opened ? (observation.releaseFirstTick - opened) / 60 : null,
    0,
    1,
  );
  number('L2-06', 'maximum admitted ambush identity ledger before retry thinning', observation.l2Maximum.ambush, 24, 24);
  if (competent) {
    const bridgeRate = evaluateRate(phase(bridgeWindow.window)?.attacksPerMinute, bridgeWindow.perMinute, bridgeWindow.ceiling);
    course.add('L2-12', 'competent bridge player attack rate', bridgeRate.value, `${bridgeWindow.perMinute}–${bridgeWindow.ceiling}`, bridgeRate.pass);
    const route = observation.l2Route;
    const density = route && route.metres > 0 ? (route.encounterIds.length * 30) / route.metres : null;
    course.add(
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
  course.number('L2-15', 'gate delay after crossing', s2?.crossedAt && s2.gateClosedAt ? (s2.gateClosedAt - s2.crossedAt) / 60 : null, 0, 1.5);
}
