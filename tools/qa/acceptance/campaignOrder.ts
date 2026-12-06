import { lastLevel, levelIds, type LevelId } from '../../../src/sim/level/level';
import type { ProgressionPreset } from '../../../src/sim/progression/Campaign';

/** Default campaign save of an adjacent level, for QA comparisons that must not name another package's ids. */
export function adjacentCampaignPreset(level: LevelId, distance: -1 | 1): ProgressionPreset {
  return `${adjacentCampaignLevel(level, distance)}-default` as ProgressionPreset;
}

/** The immediate predecessor in campaign order. */
export function precedingCampaignLevel(level: LevelId): LevelId {
  return adjacentCampaignLevel(level, -1);
}

/** Immediate next campaign level for generic QA boundary checks. */
export function followingCampaignLevel(level: LevelId): LevelId {
  return adjacentCampaignLevel(level, 1);
}

function adjacentCampaignLevel(level: LevelId, distance: -1 | 1): LevelId {
  const index = levelIds.indexOf(level),
    adjacent = levelIds[index + distance];
  if (!adjacent) throw new Error(`No level ${distance < 0 ? 'before' : 'after'} ${level}`);
  return adjacent;
}

/** Tours seed from the last level's preset so each level's route is compared at the same progression point. */
export function progressedSeed(): LevelId {
  return lastLevel();
}
