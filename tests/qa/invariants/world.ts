import { loadLevel as loadHeadless } from '../../../tools/sim-runner/load';
import { type LevelId } from '../../../src/sim/missions/level';
import { newCampaign, preset, type ProgressionPreset } from '../../../src/sim/progression/Campaign';
import type { SimWorld } from '../../../src/sim/world/SimWorld';

/** The shared headless loader with the level's QA save (a new campaign for L1, else the level's default preset). */
export async function loadLevel(id: LevelId, seed: number, tier: 'high' | 'low' = 'high'): Promise<SimWorld> {
  const campaign = id === 'L1' ? newCampaign('female', seed) : preset(`${id}-default` as ProgressionPreset);
  campaign.seed = seed;
  campaign.settings.quality = tier;
  return loadHeadless(id, seed, campaign);
}
