import { batteries } from './batteries';
/** Owns controlled fixture cases and their stable receipt clauses. */
import { l3FallbackProbe } from './fallback';
import { l3PressureProbe } from './pressure';
import { l3, l3PopulationRange } from '../../../../../src/levels/L3/data';
import { type FixtureContext, type FixtureTasks } from '../fixtureContext';
import { nativeWeapons } from '../nativeWeapons';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  const { tier, result, add, fixture } = context;
  const tasks: FixtureTasks = {};
  tasks['fallback-boundaries'] = async () => {
    await fixture('L3 exact fallback boundaries', async () => {
      const cases = await l3FallbackProbe();
      add(
        'L3-04',
        'controlled first-of fallback boundaries',
        cases,
        '3turned /8inside /3600ticks; exact threshold and priority; station cohort excluded',
        cases.every(test => test.pass),
      );
    });
  };
  tasks['forward-pressure'] = async () => {
    await fixture('L3 forward pressure admission', async () => {
      const pressure = await l3PressureProbe(tier),
        pressureRange = l3PopulationRange(l3.density.pressure.count);
      result.observations = { ...result.observations, forwardPressure: pressure };
      add(
        'L3-10',
        'native idle pressure schedule and offscreen source band',
        pressure.batches,
        `idle≥20s;${pressureRange[0]}–${pressureRange[1]} queued;source15–35m behind and offscreen`,
        pressure.queuedPass,
      );
      add(
        'L3-10',
        'native idle pressure actual admissions per full ten-second window',
        pressure.windows,
        `${pressureRange[0]}–${pressureRange[1]} actual admissions per10s, distinct from pending demand`,
        pressure.windows.length
          ? pressure.windows.every(
              w => w.actualAdmissions >= pressureRange[0] && w.actualAdmissions <= pressureRange[1],
            )
          : undefined,
      );
      add(
        'L3-10',
        'native pressure queued admissions stop on advance',
        pressure.resumed,
        'pressure clock cleared and zero unadmitted pressure entries after advancing',
        pressure.stoppedOnAdvance,
      );
    });
  };
  tasks['native-weapons'] = () =>
    nativeWeapons(context, {
      weapons: ['weapon.handgun'],
      flanks: [false],
      specimen: 'infected.runner',
      hp: 40,
      report({ value, dead, hits }, add) {
        add('L3-01', 'handgun hits versus40 HP specimen', value, '2 hits', dead && hits === 2);
      },
    });

  tasks['production-batteries'] = () =>
    fixture('production input batteries', async () => {
      result.observations = {};
      await batteries(tier, add, result.observations);
    });
  return tasks;
}
