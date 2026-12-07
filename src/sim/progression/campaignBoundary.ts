import { isAfter, isAtOrAfter, isLevelId, nextLevel, previousLevel, type LevelId } from '../level/level';
import type { CampaignSave } from './Campaign';

export type CampaignBoundary = 'before' | 'entering' | 'completed' | 'past';
export function boundaryOf(saveOrRecord: unknown, ownId: LevelId): CampaignBoundary {
  if (!saveOrRecord || typeof saveOrRecord !== 'object') return 'before';
  const record = saveOrRecord as Record<string, unknown>;
  const completed = record.completedThrough;
  const unlocked = record.unlockedLevel;
  if (completed === ownId) return 'completed';
  if ((isLevelId(completed) && isAfter(completed, ownId)) || (isLevelId(unlocked) && isAfter(unlocked, ownId))) return 'past';
  if (unlocked === ownId || (completed === previousLevel(ownId) && unlocked === previousLevel(ownId))) return 'entering';
  return 'before';
}
export function enterLevel(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId): void {
  const record = saveOrRecord as Record<string, unknown>;
  record.completedThrough = previousLevel(ownId) ?? null;
  record.unlockedLevel = ownId;
}
export function completeThrough(saveOrRecord: CampaignSave | Record<string, unknown>, ownId: LevelId): void {
  const record = saveOrRecord as Record<string, unknown>;
  const current = record.completedThrough;
  record.completedThrough = isLevelId(current) && isAtOrAfter(current, ownId) ? current : ownId;
  record.unlockedLevel = nextLevel(ownId) ?? ownId;
}
