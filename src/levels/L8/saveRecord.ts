import type { EntitySnapshot } from '../../sim/world/types';
import { validCivilian } from '../../sim/progression/Save';

declare module '../../sim/progression/Campaign' { interface CampaignLevelRecords { l8EscapedSurvivors?: EntitySnapshot[] } }
declare module '../../sim/missions/types' { interface LevelResults { escapedSurvivors?: EntitySnapshot[]; survivors?: string[] } }

/** Upgrade a pre-F7 checkpoint seam: open doors were `[id, door]` tuples and the boarding record was wrapped as
 * `{ state, tick }`; the old seam carried its own `tick`, which the checkpoint's rebase no longer reads. */
export function migrateL8Seam(saved: unknown): unknown {
  if (!saved || typeof saved !== 'object') return saved;
  const data = structuredClone(saved) as Record<string, unknown>;
  delete data.tick;
  if (Array.isArray(data.doors))
    data.doors = data.doors.map(door => (Array.isArray(door) && door.length === 2 ? { id: String(door[0]), door: door[1] } : door));
  const boarding = data.boarding;
  if (boarding && typeof boarding === 'object' && 'state' in boarding) data.boarding = (boarding as { state: unknown }).state;
  return data;
}
/** Upgrade the old L8 route leg in checkpoint actor records. */
export function migrateL8SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const leg = (value: unknown): unknown => {
    if (typeof value !== 'string') return value;
    const names: Record<string, string> = {
      'l8-gate': 'gate', 'l8-south-gate': 'south-gate', 'l8-west-gate': 'west-gate',
      'l8-north-gate': 'north-gate', 'l8-north-side': 'north-side', 'l8-north-attack': 'north-attack',
    };
    return names[value] ?? value;
  };
  const migrate = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      let copy: unknown[] | undefined;
      value.forEach((item, index) => { const next = migrate(item); if (next !== item) (copy ??= [...value])[index] = next; });
      return copy ?? value;
    }
    if (!value || typeof value !== 'object') return value;
    const source = value as Record<string, unknown>;
    let copy: Record<string, unknown> | undefined;
    for (const [key, item] of Object.entries(source)) { const next = migrate(item); if (next !== item) (copy ??= { ...source })[key] = next; }
    const actor = copy ?? source, infected = actor.infected;
    if (!infected || typeof infected !== 'object') return copy ?? value;
    const old = infected as Record<string, unknown>;
    if (typeof old.breachApproach !== 'string' || typeof leg(old.breachApproach) !== 'string' || leg(old.breachApproach) === old.breachApproach) return copy ?? value;
    const levelActor = actor.levelActor && typeof actor.levelActor === 'object' ? actor.levelActor as Record<string, unknown> : {};
    const l8Gate = levelActor.l8Gate && typeof levelActor.l8Gate === 'object' ? levelActor.l8Gate as Record<string, unknown> : {};
    const nextInfected = { ...old }; delete nextInfected.breachApproach;
    return { ...actor, infected: nextInfected, levelActor: { ...levelActor, l8Gate: { leg: leg(old.breachApproach), ...l8Gate } } };
  };
  const withHandover = migrateL8Handover(raw);
  return migrate(withHandover) as Record<string, unknown>;
}
/** Move L8's legacy escape payload out of result statistics into its campaign record. */
function migrateL8Handover(raw: Record<string, unknown>): Record<string, unknown> {
  const results = raw.results;
  if (!results || typeof results !== 'object' || Array.isArray(results)) return raw;
  const all = results as Record<string, unknown>, legacy = all.L8;
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return raw;
  const result = { ...(legacy as Record<string, unknown>) }, group = result.escapedSurvivors;
  if (group === undefined && result.survivors === undefined) return raw;
  delete result.escapedSurvivors;
  delete result.survivors;
  return {
    ...raw,
    ...(group !== undefined && raw.l8EscapedSurvivors === undefined ? { l8EscapedSurvivors: group } : {}),
    results: { ...all, L8: result },
  };
}

/** L8's escape record contains only the civilians handed on from the zoo. */
export function validL8SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const result = save.results?.L8;
  const group = save.l8EscapedSurvivors;
  return (!result || (result.escapedSurvivors === undefined && result.survivors === undefined)) &&
    (group === undefined || (group.every(validCivilian) && new Set(group.map(actor => actor.id)).size === group.length));
}
