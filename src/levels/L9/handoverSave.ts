/**
 * Save validation of the committed crossing hand-over (`CampaignSave.crossingHandover`, written by `commitCrossingHandover`):
 * a save past the crossing must carry it, and it must be well formed (`LevelCampaign.validSave`).
 */
import { catalog } from '../../data/actions/catalog';
import type { CampaignSave } from '../../sim/progression/Campaign';
import { validCorgi } from '../../sim/progression/Save';
import { boundaryOf } from '../../sim/progression/campaignBoundary';

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string') && new Set(v).size === v.length;

export function validCrossingHandover(save: CampaignSave): boolean {
  if (['completed', 'past'].includes(boundaryOf(save, 'L9')) && !save.crossingHandover) return false;
  const h: unknown = save.crossingHandover;
  if (h === undefined) return true;
  if (record(h) && h.corgi !== undefined && !validCorgi(h.corgi)) return false;
  if (record(h) && h.researchCompanion !== undefined) {
    const e = h.researchCompanion;
    if (
      !record(e) ||
      !Number.isSafeInteger(e.id) ||
      Number(e.id) <= 1 ||
      e.infected ||
      e.infection ||
      !record(e.civilian) ||
      !record(e.civilian.survivor) ||
      !['sam', 'reyes'].includes(String(e.civilian.survivor.key)) ||
      !record(e.health) ||
      !Number.isFinite(e.health.current) ||
      !Number.isFinite(e.health.max) ||
      Number(e.health.current) <= 0 ||
      Number(e.health.current) > Number(e.health.max) ||
      !record(e.transform) ||
      !['x', 'y', 'z', 'yaw'].every(k => Number.isFinite((e.transform as Record<string, unknown>)[k]))
    )
      return false;
  }
  if (record(h) && h.wreckStage !== undefined && !Number.isFinite(h.wreckStage)) return false;
  // PO 2026-11-19: new handovers commit unarmed (fists owned; the axe is in lostWeapons).
  // Saves committed before that date keep their axe shape and must stay loadable, so
  // either start weapon is valid and the axe is no longer excluded from the lost history.
  if (
    !record(h) ||
    h.applied !== true ||
    h.checkpoint !== 'cure-crash' ||
    !record(h.anchor) ||
    !['x', 'y', 'z', 'yaw'].every(k => Number.isFinite((h.anchor as Record<string, unknown>)[k])) ||
    !Number.isFinite(h.preCrashDurability) ||
    Number(h.preCrashDurability) < 0 ||
    !strings(h.lostWeapons) ||
    h.lostWeapons.some(id => !Object.hasOwn(catalog, id) || catalog[id].category === 'ability') ||
    !Array.isArray(h.shelteredPassengers) ||
    !h.shelteredPassengers.every(
      e =>
        record(e) &&
        Number.isSafeInteger(e.id) &&
        Number(e.id) > 1 &&
        ['civilian', 'escort'].includes(String(e.kind)) &&
        record(e.health) &&
        Number(e.health.current) > 0 &&
        Number(e.health.current) <= Number(e.health.max) &&
        record(e.transform) &&
        ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite((e.transform as Record<string, unknown>)[k])),
    ) ||
    new Set(h.shelteredPassengers.map(e => e.id)).size !== h.shelteredPassengers.length ||
    !['completed', 'past'].includes(boundaryOf(save, 'L9')) ||
    save.transport ||
    save.pending ||
    !(save.ownedActions.includes('weapon.fists') || save.ownedActions.includes('weapon.fire-axe'))
  )
    return false;
  return true;
}
