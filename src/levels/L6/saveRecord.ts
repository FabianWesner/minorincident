declare module '../../sim/missions/types' {
  interface LevelResults { survivorsIn?: number; survivorsLost?: number }
}

/** Move the legacy L6 exit group out of results and into L6's handover record. */
export function migrateL6SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const results = raw.results;
  const all = results && typeof results === 'object' && !Array.isArray(results) ? results as Record<string, unknown> : undefined;
  const legacy = all?.L6;
  const result = legacy && typeof legacy === 'object' && !Array.isArray(legacy) ? { ...(legacy as Record<string, unknown>) } : undefined;
  const group = result?.escapedSurvivors ?? raw.l6EscapedSurvivors;
  if (result) { delete result.escapedSurvivors; delete result.survivors; }
  const migrated: Record<string, unknown> = { ...raw };
  if (result && all) migrated.results = { ...all, L6: result };
  if (group !== undefined && raw.arrivingGroup === undefined && raw.completedLevels === 6)
    migrated.arrivingGroup = { from: 'L6', survivors: group };
  delete migrated.l6EscapedSurvivors;
  return migrated;
}

/** L6 owns the carried group and ensures its actors remain valid civilian snapshots. */
export function validL6SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const result = save.results?.L6;
  return !result || result.escapedSurvivors === undefined;
}
