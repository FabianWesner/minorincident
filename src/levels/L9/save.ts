/**
 * The L9 crash record in the campaign save (`l9Crash`, the package's `campaign.saveRecord`): migration of records written by
 * older builds and the validation that runs before any physics body is rebuilt from it.
 */
import { catalog } from '../../data/actions/catalog';
import type { CampaignSave } from '../../sim/progression/Campaign';
import { boundaryOf, completeThrough } from '../../sim/progression/campaignBoundary';
import { validTransport } from '../../sim/progression/Save';

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string') && new Set(v).size === v.length;

/** Validate the fixed crash resume record before any physics bodies are rebuilt. */
function validCrash(raw: unknown): boolean {
  if (!record(raw) || !record(raw.state) || !record(raw.player) || !record(raw.vehicle)) return false;
  const s = raw.state,
    p = raw.player,
    car = raw.vehicle;
  const pose = (v: unknown): boolean => record(v) && ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite(v[k]));
  const health = (v: unknown, alive: boolean): boolean =>
    record(v) &&
    Number.isFinite(v.current) &&
    Number.isFinite(v.max) &&
    Number(v.max) > 0 &&
    Number(v.current) >= (alive ? 1 : 0) &&
    Number(v.current) <= Number(v.max);
  if (
    raw.actors !== undefined &&
    (!Array.isArray(raw.actors) ||
      raw.actors.length > 2000 ||
      !raw.actors.every(
        e =>
          record(e) && Number.isSafeInteger(e.id) && Number(e.id) > 1 && e.id !== s.carId && pose(e.transform) && health(e.health, false),
      ) ||
      new Set(raw.actors.map(e => (e as Record<string, unknown>).id)).size !== raw.actors.length)
  )
    return false;
  return (
    Number.isSafeInteger(raw.tick) &&
    Number(raw.tick) >= 0 &&
    Number.isSafeInteger(s.startedAt) &&
    Number(s.startedAt) <= Number(raw.tick) &&
    ['driving', 'approach', 'fall', 'impact', 'dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap', 'done'].includes(String(s.phase)) &&
    Number.isSafeInteger(s.carId) &&
    Number(s.carId) > 1 &&
    Number.isFinite(s.preCrashDurability) &&
    Number(s.preCrashDurability) >= 0 &&
    pose(s.from) &&
    ['crawl-start', 'crawl-fallback'].includes(String(s.safeAnchor)) &&
    typeof s.finished === 'boolean' &&
    s.finished === (s.phase === 'done') &&
    typeof s.ended === 'boolean' &&
    (!s.ended || s.finished) &&
    p.id === 1 &&
    pose(p.transform) &&
    health(p.health, true) &&
    record(p.survivor) &&
    car.id === s.carId &&
    car.archetype === 'vehicle.military-apc' &&
    pose(car.transform) &&
    health(car.health, false) &&
    record(car.vehicle) &&
    (!['driving', 'approach', 'fall'].includes(String(s.phase))
      ? car.vehicle.damage === 'exploded' && car.vehicle.driver === null
      : car.vehicle.driver === 1)
  );
}

/** Upgrades the crash record of an older save (and commits the crossing a finished crash record already implies). */
function migrateCrash(raw: Record<string, unknown>): Record<string, unknown> {
  // Retired pre-finale breakdown saves retain their position, roster and zero durability.
  if (
    record(raw) &&
    boundaryOf(raw, 'L9', 'stored') === 'entering' &&
    record(raw.l9Crash) &&
    record(raw.l9Crash.state) &&
    raw.l9Crash.state.phase === 'driving' &&
    record(raw.l9Crash.vehicle) &&
    record(raw.l9Crash.vehicle.health) &&
    raw.l9Crash.vehicle.health.current === 0 &&
    record(raw.l9Crash.vehicle.vehicle)
  ) {
    const copy = structuredClone(raw.l9Crash);
    const car = copy.vehicle as Record<string, unknown>;
    car.vehicle = { ...(car.vehicle as Record<string, unknown>), floor: true, damage: 'normal', explodeAt: null, driver: 1 };
    raw = { ...raw, l9Crash: copy };
  }
  // S6 saves written after the crawl had no L10 transaction yet. Commit the same reset on load.
  // PO 2026-11-19: the reset is unarmed (fists); the axe joins the lost arsenal history.
  if (record(raw) && boundaryOf(raw, 'L9', 'stored') === 'completed' && validCrash(raw.l9Crash) && strings(raw.ownedActions)) {
    const crash = raw.l9Crash as NonNullable<CampaignSave['l9Crash']>;
    if (crash.state.finished) {
      const transport = validTransport(raw.transport) ? (raw.transport as NonNullable<CampaignSave['transport']>) : null;
      const out: Record<string, unknown> = {
        ...raw,
        ownedActions: ['weapon.fists', ...raw.ownedActions.filter(id => catalog[id]?.category === 'ability')],
        racks: { LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] },
        selectedAction: 'weapon.fists',
        crossingHandover: {
          applied: true,
          checkpoint: 'cure-crash',
          anchor: { ...crash.player.transform },
          preCrashDurability: crash.state.preCrashDurability,
          lostWeapons: raw.ownedActions.filter(id => catalog[id]?.category !== 'ability'),
          shelteredPassengers: transport?.occupants.filter(e => e.id !== 1 && !e.companion) ?? [],
        },
      } as Record<string, unknown>;
      completeThrough(out, 'L9', 'stored');
      delete out.l9Crash;
      delete out.transport;
      delete out.pending;
      raw = out;
    }
  }
  // Older L9 saves paused during the interactive crawl now resume in the same
  // safe authored ending, with no input route or reliance on a crawl anchor.
  if (record(raw) && record(raw.l9Crash) && record(raw.l9Crash.state) && raw.l9Crash.state.phase === 'crawl') {
    const crash = structuredClone(raw.l9Crash) as Record<string, unknown>,
      state = crash.state as Record<string, unknown>;
    state.phase = 'dazed';
    state.startedAt = 0;
    state.dazedAt = 0;
    state.safeAnchor = state.crawlAnchor ?? 'crawl-start';
    delete state.crawlAnchor;
    delete state.crawlProgress;
    delete state.endingAt;
    crash.tick = 0;
    raw = { ...raw, l9Crash: crash };
  }
  if (
    record(raw) &&
    record(raw.l9Crash) &&
    record(raw.l9Crash.state) &&
    raw.l9Crash.state.safeAnchor === undefined &&
    raw.l9Crash.state.crawlAnchor !== undefined
  ) {
    const crash = structuredClone(raw.l9Crash) as Record<string, unknown>,
      state = crash.state as Record<string, unknown>;
    state.safeAnchor = state.crawlAnchor;
    delete state.crawlAnchor;
    raw = { ...raw, l9Crash: crash };
  }
  return raw;
}

export const l9CrashRecord = {
  key: 'l9Crash',
  migrate: migrateCrash,
  /** A crash record is valid on its own and never next to the committed crossing. */
  valid: (save: CampaignSave): boolean => save.l9Crash === undefined || (!save.crossingHandover && validCrash(save.l9Crash)),
};
