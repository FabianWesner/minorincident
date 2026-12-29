/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { runLevel } from '../../../../sim-runner/levels';
import { loadLevel } from '../../../../sim-runner/load';
import type { Tier } from '../../../accept/probe';
import { relocatePlayer } from '../../../../../src/sim/missions/kit/placement';
import { l7CorridorAnchors } from '../../../../../src/levels/L7/corridor';
import { l7DepartureOf, l7EncountersOf } from '../../../../../src/levels/L7/services';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
export async function edgeFixtures(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  const trace: { tick: number; phase: string; x: number; z: number }[] = [];
  const entered = new Map<number, number>(),
    boarded: { id: number; tick: number }[] = [];
  const elsewhere: number[] = [];
  let seeded = false;
  let start: { tick: number; x: number; z: number; aliveElsewhere: number; livingElsewhere: number } | null = null;
  let end: { tick: number; x: number; z: number; alive: number } | null = null;
  const run = await runLevel('L7', 'complete', 1, 600, 'auto', undefined, undefined, 0, {
    quality: tier,
    beforeBegin: world => {
      const update = world.update.bind(world);
      world.update = () => {
        update();
        const state = l7DepartureOf(world)!.state,
          bus = world.entities.get(state.busId)!.transform;
        if (state.phase === 'boarding' && !seeded) {
          seeded = true;
          // Capability fixture: when the level's own population leaves spare
          // concurrency, admit up to ten extra ordinary enemies far from the
          // boarding lane. A cap-saturated departure (the sustained corridor
          // stream) has living infected elsewhere already; the clause below
          // counts every living one, so a full cap is not a fixture error.
          const nav = world.systems.infected!.infectedNav;
          for (let i = 0; i < 10; i++) {
            const cell = nav.nearestCell(40 + i * 1.5, -40, 0.35);
            if (cell >= 0) {
              try {
                const id = world.systems.infected!.spawn('infected.runner', { x: nav.x(cell), z: nav.z(cell) });
                if (id) elsewhere.push(id);
              } catch {
                break;
              }
            }
          }
        }
        for (const [id, tick] of Object.entries(l7DepartureOf(world)!.boarding.state.entering))
          if (!entered.has(Number(id))) entered.set(Number(id), tick);
        if (state.phase === 'departing' || state.phase === 'done') {
          start ??= {
            tick: state.startedAt,
            x: bus.x,
            z: bus.z,
            aliveElsewhere: elsewhere.filter(id => {
              const e = world.entities.get(id);
              return !!e && e.health.current > 0 && !e.hidden && !e.pendingAdmission;
            }).length,
            livingElsewhere: world.systems.infected!.active.filter(
              e =>
                e.health.current > 0 && !e.hidden && !e.pendingAdmission && Math.hypot(e.transform.x - bus.x, e.transform.z - bus.z) > 20,
            ).length,
          };
          if (world.tick % 15 === 0 || state.phase === 'done') trace.push({ tick: world.tick, phase: state.phase, x: bus.x, z: bus.z });
          // Close the window at the first 'done' tick: the bus has reached its
          // final pose there. The mission's 5-second action run-out (PO
          // 2026-10-13) keeps the phase 'done' while engaged remnants delay
          // level.completed; overwriting `end` through that tail counted those
          // stationary ticks as departure duration (measured 14 s vs the
          // authored 9-second cinematic).
          if (state.phase === 'done')
            end ??= {
              tick: world.tick,
              x: bus.x,
              z: bus.z,
              alive: world.systems.infected!.active.filter(e => e.health.current > 0 && !e.hidden).length,
            };
        }
      };
      world.events.on('mission.signal', event => {
        if (event.type === 'mission.signal' && event.name === 'l7.survivor-boarded' && event.actorId !== undefined)
          boarded.push({ id: event.actorId, tick: event.tick });
      });
    },
  });
  const first = start as { tick: number; x: number; z: number; aliveElsewhere: number; livingElsewhere: number } | null,
    last = end as { tick: number; x: number; z: number; alive: number } | null;
  const seconds = first && last ? (last.tick - first.tick) / 60 : null;
  const metres = first && last ? Math.hypot(last.x - first.x, last.z - first.z) : null;
  const entries = [...entered].map(([id, tick]) => ({ id, tick })).sort((a, b) => a.tick - b.tick);
  const spacing = entries.slice(1).map((entry, i) => entry.tick - entries[i].tick);
  const value = {
    setup:
      'ordinary mortal native L7 input; capability fixture admits up to ten extra ordinary enemies elsewhere at boarding when the level leaves spare concurrency; read-only bus and passenger observations on every tick',
    run,
    first,
    last,
    elsewhere,
    seconds,
    metres,
    entries,
    boarded,
    spacing,
    trace,
  };
  observations['L7/departure'] = value;
  add(
    'L7-11',
    'actual uninterrupted departure duration and bus displacement',
    value,
    '6–10 seconds; bus moves at least30m',
    run.completed && seconds !== null && metres !== null ? seconds >= 6 && seconds <= 10 && metres >= 30 : undefined,
  );
  add(
    'L7-10',
    'actual passenger door-entry spacing',
    { entries, boarded, spacing },
    'one new passenger at most every15ticks; every entry finishes',
    run.completed && entries.length
      ? spacing.every(gap => gap >= 15) && entries.every(entry => boarded.some(b => b.id === entry.id))
      : undefined,
  );
  // The criterion's "at least10 admitted living infected may remain elsewhere" counts every living admitted infected beyond the boarding lane, not only fixture-seeded ones; a cap-saturated run satisfies it with its own population.
  add(
    'L7-10',
    'living infected remaining when boarding has finished',
    first
      ? {
          tick: first.tick,
          alive: first.aliveElsewhere,
          livingElsewhere: first.livingElsewhere,
          seeded: elsewhere.length,
          ids: elsewhere,
        }
      : null,
    'at least10 admitted living infected may remain elsewhere at departure start',
    first && first.livingElsewhere >= 10 ? run.completed : undefined,
  );
  // Isolate the actual departure controller's no-progress timer. The follower
  // is deliberately stationary/offscreen; other controller/AI ticks do not run.
  const stalled = await loadLevel('L7', 1, undefined, 0, { quality: tier });
  try {
    stalled.systems.missions!.begin();
    stalled.update();
    const departure = l7DepartureOf(stalled)!,
      roster = l7EncountersOf(stalled)!.state.roster,
      survivor = roster[0];
    for (const entry of roster) {
      entry.status = entry === survivor ? 'following' : 'dead';
      if (entry !== survivor) stalled.entities.get(entry.id)!.health.current = 0;
    }
    const entity = stalled.entities.get(survivor.id)!,
      nav = stalled.systems.infected!.nav;
    const cell = nav.nearestCell(30, -40, 0.35);
    entity.hidden = false;
    entity.health.current = entity.health.max;
    Object.assign(entity.transform, { x: nav.x(cell), z: nav.z(cell) });
    stalled.spatial.set(entity.id, entity.transform.x, entity.transform.z);
    const boarding = l7CorridorAnchors['l7-bus-boarding'].position;
    relocatePlayer(stalled, boarding[0], boarding[2]);
    const events: { name: string; tick: number; actorId?: number }[] = [];
    stalled.events.on('mission.signal', event => {
      if (event.type === 'mission.signal' && event.actorId === entity.id && /l7.survivor-(recovered|assisted|boarded)/.test(event.name))
        events.push({ name: event.name, tick: event.tick, actorId: event.actorId });
    });
    const firstSampleTick = stalled.tick + 1;
    for (let i = 0; i <= 20 * 60 + 40; i++) {
      stalled.tick++;
      departure.update();
    }
    const recovered = events.find(e => e.name === 'l7.survivor-recovered'),
      aboard = events.find(e => e.name === 'l7.survivor-boarded');
    const recoveryTicks = recovered ? recovered.tick - firstSampleTick : null;
    const value = {
      setup:
        'isolated departure controller; one stationary offscreen living follower; remaining roster starts dead as fixture setup; controller ticks only, no follower movement or combat simulation',
      firstSampleTick,
      id: entity.id,
      events,
      recoveryTicks,
      alive: entity.health.current > 0,
      aboard: departure.boarded.includes(entity.id),
    };
    observations['L7/stalled-boarding'] = value;
    add(
      'L7-10',
      'offscreen stalled boarding recovery after20s',
      value,
      'no early recovery; actual recovery at1200ticks without progress; same living actor finishes ordinary36tick door entry',
      recoveryTicks === 1200 && !!aboard && aboard.tick - recovered!.tick === 36 && value.alive && value.aboard,
    );
  } finally {
    stalled.dispose();
  }
}
