import type { EntitySnapshot } from '../../sim/world/types';
import { foldLegacyHandover } from '../../sim/progression/legacyHandover';

declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords { l7Companion?: EntitySnapshot }
}

declare module '../../sim/missions/types' {
  interface LevelResults { evacueeKeys?: string[]; companion?: EntitySnapshot }
}

/** Move the legacy L7 exit group and companion out of results into L7's campaign records. */
export function migrateL7SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const folded = foldLegacyHandover(raw, 'L7', ['l7EscapedSurvivors', 'handedOverSurvivors'], raw.completedLevels === 7);
  const results = folded.results;
  const all = results && typeof results === 'object' && !Array.isArray(results) ? results as Record<string, unknown> : undefined;
  const legacy = all?.L7;
  const result = legacy && typeof legacy === 'object' && !Array.isArray(legacy) ? { ...(legacy as Record<string, unknown>) } : undefined;
  const companion = result?.companion;
  let changed = false;
  if (result) {
    for (const field of ['escapedSurvivors', 'companion', 'survivors']) {
      if (result[field] !== undefined) { delete result[field]; changed = true; }
    }
  }
  const migrated: Record<string, unknown> = { ...folded };
  if (raw.completedLevels === 6 && raw.unlockedLevel === 6) migrated.unlockedLevel = 7;
  if (companion !== undefined && raw.l7Companion === undefined) migrated.l7Companion = companion;
  if (changed && result && all) migrated.results = { ...all, L7: result };
  return migrated;
}

/** L7 owns both handover snapshots, including the protected companion's separate record. */
export function validL7SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const result = save.results?.L7;
  return (!result || (result.escapedSurvivors === undefined && result.evacueeKeys === undefined && result.companion === undefined)) &&
    (save.l7Companion === undefined || validCompanion(save.l7Companion));
}

function validCompanion(value: unknown): value is EntitySnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const actor = value as Record<string, unknown>;
  return Number.isSafeInteger(actor.id) && Number(actor.id) > 1 && !!actor.companion &&
    !!actor.transform && typeof actor.transform === 'object' && !!actor.health && typeof actor.health === 'object';
}
