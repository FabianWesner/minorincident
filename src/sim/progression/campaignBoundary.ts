import { levelNumber, nextLevelNumber, previousLevelNumber, noCompletedLevels, runtimeLevelNumber, type LevelId } from '../level/level';
import type { CampaignSave } from './Campaign';

export type CampaignBoundary = 'before' | 'entering' | 'completed' | 'past';

/** Read a campaign save or untrusted save record relative to one level's campaign boundary. */
export function boundaryOf(saveOrRecord: unknown, ownId: LevelId): CampaignBoundary {
  if (!saveOrRecord || typeof saveOrRecord !== 'object') return 'before';
  const record = saveOrRecord as Record<string, unknown>;
  const completed = runtimeLevelNumber(record.completedLevels);
  const unlocked = runtimeLevelNumber(record.unlockedLevel);
  const own = levelNumber(ownId);
  if (completed === own) return 'completed';
  if ((completed !== undefined && completed > own) || (unlocked !== undefined && unlocked > own)) return 'past';
  if (unlocked === own || (completed === previousLevelNumber(own) && unlocked === previousLevelNumber(own))) return 'entering';
  return 'before';
}

/** Set campaign progress at the start of its own level, for a save or a raw migration record. */
export function enterLevel(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId): void {
  const boundary = levelNumber(ownId);
  saveOrRecord.completedLevels = previousLevelNumber(boundary);
  saveOrRecord.unlockedLevel = boundary;
}

/** Commit completion through the owning level and unlock its successor. */
export function completeThrough(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId): void {
  const completed = levelNumber(ownId);
  const current = runtimeLevelNumber(saveOrRecord.completedLevels) ?? noCompletedLevels;
  const nextCompleted = current > completed ? current : completed;
  saveOrRecord.completedLevels = nextCompleted;
  saveOrRecord.unlockedLevel = nextLevelNumber(completed);
}
