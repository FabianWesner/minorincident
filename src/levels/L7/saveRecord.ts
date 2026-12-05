import type { EntitySnapshot } from '../../sim/world/types';
import { validCivilian } from '../../sim/progression/Save';

declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords { l7EscapedSurvivors?: EntitySnapshot[]; l7Companion?: EntitySnapshot }
}

declare module '../../sim/missions/types' {
  interface LevelResults { evacueeKeys?: string[]; companion?: EntitySnapshot }
}

/** Move the legacy L7 exit group and companion out of results into L7's campaign records. */
export function migrateL7SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const results = raw.results;
  if (!results || typeof results !== 'object' || Array.isArray(results)) return raw;
  const all = results as Record<string, unknown>, legacy = all.L7;
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return raw;
  const result = { ...(legacy as Record<string, unknown>) };
  let changed = false;
  for (const [from, to] of [['escapedSurvivors', 'l7EscapedSurvivors'], ['companion', 'l7Companion']]) {
    if (result[from] === undefined) continue;
    if (raw[to] === undefined) raw = { ...raw, [to]: result[from] };
    delete result[from];
    changed = true;
  }
  if (result.survivors !== undefined) { delete result.survivors; changed = true; }
  return changed ? { ...raw, results: { ...all, L7: result } } : raw;
}

/** L7 owns both handover snapshots, including the protected companion's separate record. */
export function validL7SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const result = save.results?.L7;
  const group = save.l7EscapedSurvivors;
  return (!result || (result.escapedSurvivors === undefined && result.evacueeKeys === undefined && result.companion === undefined)) &&
    (group === undefined || (group.every(validCivilian) && new Set(group.map(actor => actor.id)).size === group.length)) &&
    (save.l7Companion === undefined || validCompanion(save.l7Companion));
}

function validCompanion(value: unknown): value is EntitySnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const actor = value as Record<string, unknown>;
  return Number.isSafeInteger(actor.id) && Number(actor.id) > 1 && !!actor.companion &&
    !!actor.transform && typeof actor.transform === 'object' && !!actor.health && typeof actor.health === 'object';
}
