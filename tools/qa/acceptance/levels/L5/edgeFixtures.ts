/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { runLevel } from '../../../../sim-runner/levels';
import { preset } from '../../../../../src/sim/progression/Campaign';
import type { MissionResult } from '../../../../../src/sim/missions/types';
import type { Tier } from '../../../accept/probe';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
export async function edgeFixtures(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  const campaign = preset('L5-default');
  campaign.settings.quality = tier;
  let result: MissionResult | null = null;
  const lost: number[] = [];
  const run = await runLevel(
    'L5',
    'complete',
    1,
    900,
    'auto',
    campaign,
    (_world, end) => {
      result = structuredClone(end);
    },
    0,
    {
      quality: tier,
      beforeBegin: world => {
        // L5 creates its roster on begin/first update. Wait for those actual entities;
        // the controller accounts for their loss on the next tick, without objective flags.
        const update = world.update.bind(world);
        world.update = () => {
          update();
          const roster = world.systems.missions!.state.l5?.survivors;
          if (!lost.length && roster?.length === 5)
            for (const entry of roster) {
              const entity = world.entities.get(entry.id)!;
              entity.health.current = 0;
              lost.push(entity.id);
            }
        };
      },
    },
  );
  const end = result as MissionResult | null;
  const value = { setup: 'all five survivor entities start at0HP; native controller accounts for loss', lost, run, result: end };
  observations['L5/zero-survivors'] = value;
  if (run.outcome === 'load-error' || lost.length !== 5) throw new Error(`zero-survivor fixture setup failed: ${JSON.stringify(run)}`);
  add(
    'L5-13',
    'zero-survivor ordinary route and rescued result',
    value,
    'complete with rescued0',
    run.completed ? end?.rescued === 0 : undefined,
  );
}
