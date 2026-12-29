/** Owns the level's authored Scene Lab staging through its production mission and ordinary world services. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabFixtureSpec, LabFixtureHost } from '../../sim/level/labFixture';
import { SimPhase } from '../../core/EventBus';
import { l7Services, l7DepartureOf } from './services';
import { LevelSevenEncounters } from './LevelSevenEncounters';
import { LevelSevenDeparture } from './LevelSevenDeparture';
export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  if (spec.l7Group) {
    world.scenario = 'L7';
    const encounters = (l7Services(world).encounters = new LevelSevenEncounters(world));
    encounters.prepare(spec.l7Group === 'start' ? undefined : []);
    for (const e of world.entities.iterate())
      if (spec.l7Group !== 'start' && e.civilian?.survivor)
        encounters.state.roster.push({
          id: e.id,
          key: e.civilian.survivor.key,
          injured: false,
          status: 'following',
          passed: false,
        });
    if (spec.l7Departure) {
      const departure = (l7Services(world).departure = new LevelSevenDeparture(world));
      departure.install();
      if (spec.l7Departure === 'follow') departure.cameraPose = () => null;
      host.vehicles.set('departure-bus', departure.state.busId);
      world.events.on('sim.tick', () => l7DepartureOf(world)?.update(), SimPhase.missions);
    }
  }
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Use the production L7 formation for authored survivor actors, without starting the mission population. */
    l7Group?: boolean | 'start';

    /** With `l7Group`: the production L7 bus (set piece, blocker), boarding of the authored survivors and the departure shot. */
    /** `follow` retains the game camera on the bus instead of the authored departure shot. */
    l7Departure?: boolean | 'follow';
  }
}
