/** L5's metro hand-over fields retain their original serialized keys. */
import { survivorRoster } from '../../data/survivorRoster';
import type { CampaignSave } from '../../sim/progression/Campaign';
import { validCivilian } from '../../sim/progression/Save';
import { l5Metro } from '../../content/districts/fairhaven/aftermath';

declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords {
    /** L4's return doorway and L5's metro hand-over, consumed by later packages. */
    shelterEntry?: { x: number; z: number; yaw: number };
    survivors?: string[];
    stationOccupants?: import('../../sim/world/types').EntitySnapshot[];
    rescuedSurvivors?: import('../../sim/world/types').EntitySnapshot[];
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string') && new Set(value).size === value.length;
const survivorKeys: ReadonlySet<string> = new Set(survivorRoster.map(survivor => survivor.key));

/** L5 validates its metro transfer and the identity list from the authored roster. */
export function validL5Save(save: CampaignSave): boolean {
  if (
    save.shelterEntry !== undefined &&
    (!record(save.shelterEntry) || ![save.shelterEntry.x, save.shelterEntry.z, save.shelterEntry.yaw].every(Number.isFinite))
  ) return false;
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
