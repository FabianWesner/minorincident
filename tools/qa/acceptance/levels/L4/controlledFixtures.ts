/** Owns controlled fixture cases and their stable receipt clauses. */
import { l4TimingFixtures } from './fixtures';
import { type FixtureContext, type FixtureTasks } from '../fixtureContext';
import { nativeWeapons } from '../nativeWeapons';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  const { tier, add, fixture } = context;
  const tasks: FixtureTasks = {};
  tasks['camera-bar-timers'] = async () => {
    await fixture('L4 camera and bar timers', () => l4TimingFixtures(tier, add));
  };
  tasks['native-weapons'] = () =>
    nativeWeapons(context, {
      weapons: ['weapon.army-mg'],
      flanks: [false, true],
      specimen: 'infected.riot',
      report({ flank, value, dead, hits, seconds }, add) {
        add(
          'L4-11',
          `${flank ? 'flank' : 'front'} MG isolated riot incapacitation`,
          value,
          flank ? '≤2 s' : '≤6 s and positive frontal damage',
          dead && seconds <= (flank ? 2 : 6) && hits > 0,
        );
      },
    });

  return tasks;
}
