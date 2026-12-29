import { seedVoteVerdict } from '../../targetPolicy';
import { edgeFixtures } from './edgeFixtures';
/** Owns controlled fixture cases and their stable receipt clauses. */
import { pickupApproachFixture, pickupApproachPass } from './pickup-approach-fixture';
import { l6Trajectories, firstBreachPass } from './trajectories';
import { type FixtureContext, type FixtureTasks } from '../fixtureContext';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  const { tier, add, fixture, result } = context;
  const tasks: FixtureTasks = {};
  tasks['pickup-classes'] = async () => {
    await fixture('all pickup classes while walking without E or clicks', async () => {
      const cells = await pickupApproachFixture(tier);
      add(
        'G-10',
        'moving approach collection for every pickup class',
        cells,
        '16/16 cells: seven weapons ground/shelf, medkit, authored L6 headlamp; moving; E/clicks false; one transaction and actual item effect; ground≤1.5m, shelf≤2.2m',
        pickupApproachPass(cells),
      );
    });
  };
  tasks['first-breach-arrivals'] = async () => {
    await fixture('actual first breach shelter-floor arrivals', async () => {
      const value = await l6Trajectories(tier);
      const seeds = [value];
      for (const seed of [2, 3]) seeds.push(await l6Trajectories(tier, seed));
      const vote = seedVoteVerdict(seeds.map(row => ({ seed: row.seed, valid: true, pass: firstBreachPass(row) })));
      add(
        'L6-03',
        'actual first breach bang clock and six shelter-floor arrivals',
        { seeds, vote },
        'breach30–40s; bang≥1.5s before; at least3 of the 4 authored bodies reach the shelter floor (PO 2026-11-25 halved L6) before second breach; canonical control identical',
        vote.pass,
      );
    });
  };

  tasks['campaign-edges'] = () =>
    fixture('campaign edge cases', async () => {
      result.observations ??= {};
      await edgeFixtures(tier, add, result.observations);
    });
  return tasks;
}
