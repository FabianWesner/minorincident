import { firstLevel, isAfter, isAtOrAfter, isLevelId, nextLevel, previousLevel, type LevelId } from '../level/level';
import type { CampaignSave } from './Campaign';

export type CampaignBoundary = 'before' | 'entering' | 'completed' | 'past';

/** The level open after completing through `completed` (null: nothing yet); stays at the last level after the finale. */
export function unlockedAfter(completed: LevelId | null): LevelId {
  return completed === null ? firstLevel() : (nextLevel(completed) ?? completed);
}

/** Read a campaign save or untrusted save record relative to one level's campaign boundary. */
export function boundaryOf(saveOrRecord: unknown, ownId: LevelId): CampaignBoundary {
  if (!saveOrRecord || typeof saveOrRecord !== 'object') return 'before';
  const record = saveOrRecord as Record<string, unknown>;
  const completed = record.completedThrough;
  const unlocked = record.unlockedLevel;
  if (completed === ownId) return 'completed';
  if ((isLevelId(completed) && isAfter(completed, ownId)) || (isLevelId(unlocked) && isAfter(unlocked, ownId))) return 'past';
  const previous = previousLevel(ownId);
  if (unlocked === ownId || (previous !== undefined && completed === previous && unlocked === previous)) return 'entering';
  return 'before';
}

/** Set campaign progress at the start of its own level, for a save or a raw migration record. */
export function enterLevel(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId): void {
  const record = saveOrRecord as Record<string, unknown>;
  record.completedThrough = previousLevel(ownId) ?? null;
  record.unlockedLevel = ownId;
}

/** Commit completion through the owning level and unlock its successor. */
export function completeThrough(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId): void {
  const record = saveOrRecord as Record<string, unknown>;
  const current = record.completedThrough;
  record.completedThrough = isLevelId(current) && isAtOrAfter(current, ownId) ? current : ownId;
  record.unlockedLevel = unlockedAfter(ownId);
}
