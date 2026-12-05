import { levelIds, type LevelId } from '../../../src/sim/level/level';
import type { ProgressionPreset } from '../../../src/sim/progression/Campaign';

/** Default campaign save of an adjacent level, for QA comparisons that must not name another package's ids. */
export function adjacentCampaignPreset(level: LevelId, distance: -1 | 1): ProgressionPreset {
  const index = levelIds.indexOf(level),
    adjacent = levelIds[index + distance];
  if (!adjacent) throw new Error(`No level ${distance < 0 ? 'before' : 'after'} ${level}`);
  return `${adjacent}-default` as ProgressionPreset;
}

/** The preceding campaign levels in chronological order. */
export function precedingCampaignLevels(level: LevelId, count: number): LevelId[] {
  const end = levelIds.indexOf(level),
    start = end - count;
  if (start < 0) throw new Error(`${level} has fewer than ${count} preceding levels`);
  return levelIds.slice(start, end);
}
