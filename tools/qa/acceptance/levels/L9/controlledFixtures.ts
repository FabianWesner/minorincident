import { edgeFixtures } from './edgeFixtures';
/** Owns the level's ordered controlled-fixture evidence. */
import type { FixtureContext, FixtureTasks } from '../fixtureContext';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  const { result, tier, add, fixture } = context;
  const tasks: FixtureTasks = {};
  tasks['campaign-edges'] = () =>
    fixture('campaign edge cases', async () => {
      result.observations ??= {};
      await edgeFixtures(tier, add, result.observations, context.following);
    });
  return tasks;
}
