import type { EntitySnapshot } from '../../sim/world/types';
import { validCivilian } from '../../sim/progression/Save';

declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords { l6EscapedSurvivors?: EntitySnapshot[] }
}

declare module '../../sim/missions/types' {
  interface LevelResults { survivors?: string[]; survivorsIn?: number; survivorsLost?: number; escapedSurvivors?: EntitySnapshot[] }
}

/** Move the legacy L6 exit group out of results and into L6's handover record. */
export function migrateL6SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const results = raw.results;
  if (!results || typeof results !== 'object' || Array.isArray(results)) return raw;
  const all = results as Record<string, unknown>, legacy = all.L6;
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return raw;
  const result = { ...(legacy as Record<string, unknown>) }, group = result.escapedSurvivors;
  if (group === undefined && result.survivors === undefined) return raw;
  delete result.escapedSurvivors;
  delete result.survivors;
  return {
    ...raw,
    ...(group !== undefined && raw.l6EscapedSurvivors === undefined ? { l6EscapedSurvivors: group } : {}),
    results: { ...all, L6: result },
  };
}

/** L6 owns the carried group and ensures its actors remain valid civilian snapshots. */
export function validL6SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const group = save.l6EscapedSurvivors;
  const result = save.results?.L6;
  return (!result || (result.escapedSurvivors === undefined && result.survivors === undefined)) &&
    (group === undefined || (group.every(validCivilian) && new Set(group.map(actor => actor.id)).size === group.length));
}
