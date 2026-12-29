/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { runLevel } from '../../../../sim-runner/levels';
import { loadLevel } from '../../../../sim-runner/load';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { completeCampaignLevel } from '../../../../../src/sim/progression/carryover';
import type { LevelId } from '../../../../../src/sim/level/level';
import type { Tier } from '../../../accept/probe';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
export async function edgeFixtures(tier: Tier, add: Add, observations: Record<string, unknown>, followingLevel: LevelId | undefined): Promise<void> {
  if (!followingLevel) throw new Error('Campaign edge fixture requires a following level');
  const campaign = preset('L9-default');
  campaign.settings.quality = tier;
  const run = await runLevel(
    'L9',
    'complete',
    1,
    900,
    'auto',
    campaign,
    (world, result) => completeCampaignLevel(campaign, 'L9', result, world),
    0,
    { quality: tier },
  );
  if (!run.completed) {
    add('L9-08', 'actual crossing transaction into L10', { run }, `completed L9 handover followed by native ${followingLevel} initialization`, undefined);
    return;
  }
  const world = await loadLevel(followingLevel, 1, campaign, 0, { quality: tier });
  try {
    const player = world.entities.get(1)!;
    const weapons = [
      ...new Set(
        ['LEFT', 'RIGHT'].flatMap(side => world.systems.combat!.runner.loadout.state[side as 'LEFT' | 'RIGHT'].rack.map(slot => slot.id)),
      ),
    ];
    const companions = [...world.entities.iterate()]
      .filter(e => e.companion)
      .map(e => ({ id: e.id, hp: e.health.current, maxHp: e.health.max, hidden: !!e.hidden }));
    const value = {
      setup: `normal L9 completion → completeCampaignLevel → fresh ${followingLevel} with same save`,
      run,
      handover: campaign.crossingHandover,
      weapons,
      hp: player.health.current,
      maxHp: player.health.max,
      hidden: !!player.hidden,
      activeVehicle: world.systems.vehicles?.active ?? null,
      companions,
    };
    observations['L9/crossing-handover'] = value;
    // PO 2026-11-19: the crossing takes the axe too — L10 starts with no weapon (fists);
    // the crash-site machete (level-acceptance L10-05) lies within ~6 m of the start.
    add(
      'L9-08',
      'actual crossing transaction into L10',
      value,
      'onfoot;fists and kick only;full ordinary health;corgi safe',
      !world.systems.vehicles?.active &&
        !player.hidden &&
        weapons.length === 2 &&
        weapons.includes('weapon.fists') &&
        weapons.includes('weapon.kick') &&
        player.health.current === player.health.max &&
        companions.length === 1 &&
        companions[0].hp === companions[0].maxHp,
    );
  } finally {
    world.dispose();
  }
}
