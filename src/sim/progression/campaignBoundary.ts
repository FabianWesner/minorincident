import { levelNumber, nextLevelNumber, previousLevelNumber, readLevelNumber, writeRuntimeLevelNumber, writeLevelNumber, noCompletedLevels, type LevelId } from '../level/level';
import type { CampaignSave } from './Campaign';

export type CampaignBoundary = 'before' | 'entering' | 'completed' | 'past';

/** Read a campaign save or untrusted save record relative to one level's campaign boundary. */
export function boundaryOf(saveOrRecord: unknown, ownId: LevelId, format: 'runtime' | 'stored' = 'runtime'): CampaignBoundary {
  if (!saveOrRecord || typeof saveOrRecord !== 'object') return 'before';
  const record = saveOrRecord as Record<string, unknown>;
  const completed = readLevelNumber(format === 'stored' ? record.completedLevels : writeRuntimeLevelNumber(record.completedLevels));
  const unlocked = readLevelNumber(format === 'stored' ? record.unlockedLevel : writeRuntimeLevelNumber(record.unlockedLevel));
  const own = levelNumber(ownId);
  if (completed === own) return 'completed';
  if ((completed !== undefined && completed > own) || (unlocked !== undefined && unlocked > own)) return 'past';
  if (unlocked === own || (completed === previousLevelNumber(own) && unlocked === previousLevelNumber(own))) return 'entering';
  return 'before';
}

/** Set campaign progress at the start of its own level, for a save or a raw migration record. */
export function enterLevel(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId, format: 'runtime' | 'stored' = 'runtime'): void {
  const boundary = levelNumber(ownId);
  saveOrRecord.completedLevels = format === 'stored' ? writeLevelNumber(previousLevelNumber(boundary)) : previousLevelNumber(boundary);
  saveOrRecord.unlockedLevel = format === 'stored' ? writeLevelNumber(boundary) : boundary;
}

/** Commit completion through the owning level and unlock its successor. */
export function completeThrough(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId, format: 'runtime' | 'stored' = 'runtime'): void {
  const completed = levelNumber(ownId);
  const current = readLevelNumber(format === 'stored' ? saveOrRecord.completedLevels : writeRuntimeLevelNumber(saveOrRecord.completedLevels)) ?? noCompletedLevels;
  const nextCompleted = current > completed ? current : completed;
  saveOrRecord.completedLevels = format === 'stored' ? writeLevelNumber(nextCompleted) : nextCompleted;
  saveOrRecord.unlockedLevel = format === 'stored' ? writeLevelNumber(nextLevelNumber(completed)) : nextLevelNumber(completed);
}
