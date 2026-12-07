import type { LevelId } from '../level/level';
import { levelAt, runtimeLevelNumber } from '../level/level';

/** Fold the legacy exit payload owned by one level into the single forward handover record. */
export function foldLegacyHandover(raw: Record<string, unknown>, level: LevelId, legacyKey: string, ownsBoundary: boolean): Record<string, unknown> {
  const results = raw.results;
  const all = results && typeof results === 'object' && !Array.isArray(results) ? results as Record<string, unknown> : undefined;
  const value = all?.[level];
  const result = value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : undefined;
  const group = ownsBoundary && raw.arrivingGroup === undefined
    ? result?.escapedSurvivors ?? raw[legacyKey]
    : undefined;
  if (result) { delete result.escapedSurvivors; delete result.survivors; }
  const migrated: Record<string, unknown> = { ...raw };
  delete migrated[legacyKey];
  if (result && all) migrated.results = { ...all, [level]: result };
  if (group !== undefined) migrated.arrivingGroup = { from: level, survivors: group };
  return migrated;
}

/** The shared legacy key was written at any forward campaign boundary. */
export function foldSharedLegacyHandover(raw: Record<string, unknown>): Record<string, unknown> {
  const { handedOverSurvivors, ...migrated } = raw;
  const completed = runtimeLevelNumber(raw.completedLevels);
  const from = completed === undefined ? undefined : levelAt(completed);
  if (raw.arrivingGroup === undefined && handedOverSurvivors !== undefined && from)
    migrated.arrivingGroup = { from, survivors: handedOverSurvivors };
  return migrated;
}
