/** L5's metro hand-over fields retain their original serialized keys. */
import { survivorRoster } from '../../data/survivorRoster';
import type { CampaignSave } from '../../sim/progression/Campaign';
import { validCivilian } from '../../sim/progression/Save';
import { l5Metro } from '../../content/districts/fairhaven/aftermath';

declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords {
    survivors?: string[];
    stationOccupants?: import('../../sim/world/types').EntitySnapshot[];
    rescuedSurvivors?: import('../../sim/world/types').EntitySnapshot[];
  }
}

declare module '../../sim/missions/types' {
  interface LevelResults {
    survivors?: string[];
    stationOccupants?: import('../../sim/world/types').EntitySnapshot[];
    rescuedSurvivors?: import('../../sim/world/types').EntitySnapshot[];
  }
}

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string') && new Set(value).size === value.length;
const survivorKeys: ReadonlySet<string> = new Set(survivorRoster.map(survivor => survivor.key));

/** Move L5's old result payload into L5's durable campaign record. */
export function migrateL5SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  if (!raw.results || typeof raw.results !== 'object' || Array.isArray(raw.results)) return raw;
  const results = raw.results as Record<string, unknown>, legacy = results.L5;
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return raw;
  const result = { ...(legacy as Record<string, unknown>) };
  let changed = false;
  for (const key of ['survivors', 'stationOccupants', 'rescuedSurvivors']) {
    if (result[key] === undefined) continue;
    if (raw[key] === undefined) raw = { ...raw, [key]: result[key] };
    delete result[key];
    changed = true;
  }
  if (!changed) return raw;
  return { ...raw, results: { ...results, L5: result } };
}

/** L5 validates its metro transfer and the identity list from the authored roster. */
export function validL5Save(save: CampaignSave): boolean {
  const result = save.results?.L5;
  if (result && (result.survivors !== undefined || result.stationOccupants !== undefined || result.rescuedSurvivors !== undefined))
    return false;
  if (
    save.stationOccupants !== undefined &&
    (!Array.isArray(save.stationOccupants) ||
      save.stationOccupants.length < l5Metro.occupantBounds.min ||
      save.stationOccupants.length > l5Metro.occupantBounds.max ||
      !save.stationOccupants.every(validCivilian) ||
      new Set(save.stationOccupants.map(entity => entity.id)).size !== save.stationOccupants.length)
  ) return false;
  if (save.survivors !== undefined && (!strings(save.survivors) || save.survivors.some(key => !survivorKeys.has(key))))
    return false;
  if (
    save.rescuedSurvivors !== undefined &&
    (!Array.isArray(save.rescuedSurvivors) ||
      save.rescuedSurvivors.length > l5Metro.rescuedSurvivorCapacity ||
      !save.rescuedSurvivors.every(validCivilian))
  ) return false;
  return true;
}

/** Validate rescued actors against L5's roster and the rest of the metro payload. */
export function validL5Handover(save: CampaignSave): boolean {
  if (save.rescuedSurvivors === undefined) return true;
  if (!save.rescuedSurvivors.every(entity => save.survivors?.includes(entity.civilian?.survivor?.key ?? ''))) return false;
  const people = [...(save.stationOccupants ?? []), ...save.rescuedSurvivors];
  return new Set(people.map(entity => entity.id)).size === people.length;
}
