import { loadLevel as loadHeadless } from '../../../tools/sim-runner/load';
import { type LevelId } from '../../../src/sim/level/level';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

/** The shared headless loader with the level's QA save (a new campaign for L1, else the level's default preset). */
export async function loadLevel(id: LevelId, seed: number, tier: 'high' | 'low' = 'high'): Promise<SimWorld> {
  const campaign = startCampaign(id, seed);
  campaign.seed = seed;
  campaign.settings.quality = tier;
  return loadHeadless(id, seed, campaign);
}
