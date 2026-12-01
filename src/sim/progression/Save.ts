import { gzipSync, gunzipSync, strFromU8, strToU8 } from 'three/addons/libs/fflate.module.js';
import { levelPackages } from '../missions/levelRegistry';
import { rocketZoomLimit } from '../../data/cameraFraming';
import { catalog, mountedActions } from '../../data/actions/catalog';
import { upgrades } from '../../data/upgrades';
import { eligible, lastLevel, meetsPrerequisite, validRacks, type CampaignSave } from './Campaign';
import { validAftermath } from './carryover';
import type { EntitySnapshot } from '../world/types';
export const SAVE_KEY = 'minor-incident.campaign';
/** The level whose mid-level resume the save carries (`cureResume`) validates and migrates it. */
function resumeCodec(): NonNullable<import('../missions/level').LevelCampaign['resume']> {
  const codec = levelPackages().find(p => p.campaign.resume)?.campaign.resume;
  if (!codec) throw new Error('No level package owns the campaign resume');
  return codec;
}
export const SAVE_ERROR = 'Save could not be loaded';
/** The keys a saved world record may carry (the L1 aftermath and the cleared infection). */
const worldKeys: Readonly<Record<keyof NonNullable<CampaignSave['world']>, true>> = { L1: true, infectionCleared: true };
/** Keys of a saved world record other than the known ones. */
function worldExtras(world: NonNullable<CampaignSave['world']>): string[] {
  return Object.keys(world).filter(k => !Object.hasOwn(worldKeys, k));
}
export type SaveResult =
  | { status: 'empty' }
  | { status: 'ok'; save: CampaignSave; dropped?: string[] }
  | { status: 'error'; message: string };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string') && new Set(v).size === v.length;
/** Bounded L5 carryover records preserve the people, rather than respawning replacements. */
function validCivilian(e: unknown): e is EntitySnapshot {
  if (!record(e) || !record(e.transform) || !record(e.health) || !record(e.civilian) || !record(e.appearance)) return false;
  const transform = e.transform;
  return (
    Number.isSafeInteger(e.id) &&
    Number(e.id) > 1 &&
    e.kind === 'civilian' &&
    ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite(transform[k])) &&
    Number.isFinite(e.health.current) &&
    Number.isFinite(e.health.max) &&
    typeof e.appearance.asset === 'string' &&
    e.appearance.asset.startsWith('npc.')
  );
}
/** PO 2026-10-12: L3 no longer grants an SMG or hunting rifle (the handgun is the only L3 firearm). Old saves hold the handgun instead; the pending reward drops its retired weapon choice flag. */
const legacyL3 = new Set(['weapon.smg', 'weapon.hunting-rifle']);
function dropLegacyL3Weapons(raw: unknown): unknown {
  if (!record(raw) || !Array.isArray(raw.ownedActions)) return raw;
  // The hunting rifle is a legitimate farm discovery in L10 (PO 2026-11-08).
  const retired = (id: unknown) => legacyL3.has(String(id)) && !(id === 'weapon.hunting-rifle' && Number(raw.unlockedLevel) >= 10);
  const swap = (ids: unknown): unknown =>
    Array.isArray(ids)
      ? [...new Set(ids.map(id => (id === 'weapon.flashbang' ? 'weapon.molotov' : retired(id) ? 'weapon.handgun' : id)))]
      : ids;
  const owned = swap(raw.ownedActions) as string[],
    out: Record<string, unknown> = { ...raw, ownedActions: owned };
  if (raw.selectedAction === 'weapon.flashbang') out.selectedAction = 'weapon.molotov';
  else if (typeof raw.selectedAction === 'string' && retired(raw.selectedAction)) out.selectedAction = 'weapon.handgun';
  if (record(raw.racks)) out.racks = { ...raw.racks, LEFT: swap(raw.racks.LEFT), RIGHT: swap(raw.racks.RIGHT) };
  if (record(raw.pending)) {
    const pending = { ...raw.pending };
    delete pending.weaponChosen;
    out.pending = pending;
  }
  return out;
}
const swapFlashbang = (ids: unknown): unknown =>
  Array.isArray(ids) ? [...new Set(ids.map(id => (id === 'weapon.flashbang' ? 'weapon.molotov' : id)))] : ids;
/** The transport handover is an exact live roster, not a set of visual seat placeholders. */
function validTransport(raw: unknown): boolean {
  if (
    !record(raw) ||
    !Number.isSafeInteger(raw.tick) ||
    Number(raw.tick) < 0 ||
    typeof raw.infiniteCharges !== 'boolean' ||
    !record(raw.vehicle) ||
    !Array.isArray(raw.occupants)
  )
    return false;
  const actor = (e: unknown): e is EntitySnapshot => {
    if (!record(e) || !record(e.transform) || !record(e.health)) return false;
    const transform = e.transform,
      health = e.health;
    return (
      Number.isSafeInteger(e.id) &&
      Number(e.id) > 0 &&
      ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite(transform[k])) &&
      Number.isFinite(health.current) &&
      Number.isFinite(health.max) &&
      Number(health.max) > 0 &&
      (Number(health.current) > 0 ||
        (e.archetype === 'vehicle.military-apc' && record(e.vehicle) && e.vehicle.floor === true && Number(health.current) === 0)) &&
      Number(health.current) <= Number(health.max)
    );
  };
  const vehicle = raw.vehicle;
  if (
    !actor(vehicle) ||
    vehicle.archetype !== 'vehicle.military-apc' ||
    !record(vehicle.vehicle) ||
    vehicle.vehicle.driver !== 1 ||
    !Array.isArray(vehicle.vehicle.passengers) ||
    !raw.occupants.every(actor)
  )
    return false;
  const ids = new Set(raw.occupants.map(e => e.id));
  return (
    ids.size === raw.occupants.length &&
    ids.has(1) &&
    !ids.has(vehicle.id) &&
    vehicle.vehicle.passengers.length === ids.size - 1 &&
    vehicle.vehicle.passengers.every(p => record(p) && p.phase === 'seated' && p.id !== 1 && ids.has(p.id)) &&
    new Set(vehicle.vehicle.passengers.map(p => p.id)).size === vehicle.vehicle.passengers.length
  );
}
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
/** Companion identity is carried independently of the sheltered human roster. */
function validCorgi(raw: unknown): boolean {
  if (!record(raw) || !record(raw.companion) || !record(raw.health) || !record(raw.transform)) return false;
  const pose = raw.transform,
    companion = raw.companion;
  return (
    Number.isSafeInteger(raw.id) &&
    Number(raw.id) > 1 &&
    raw.archetype === 'char.corgi' &&
    raw.kind === 'companion' &&
    ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite(pose[k])) &&
    Number(raw.health.current) > 0 &&
    Number(raw.health.current) <= Number(raw.health.max) &&
    Array.isArray(companion.path) &&
    ['courage', 'until', 'barkAt', 'hurtAt'].every(k => Number.isFinite(companion[k]))
  );
}
/** Infected state keys renamed since saves were written: the human brain was `l1`, level-named fields became neutral. */
const renamedInfectedKeys: Readonly<Record<string, string>> = {
  l1: 'human',
  l4FlankTarget: 'flankTarget',
  l4ArmyApproach: 'armyApproach',
  l8ShotRefreshAt: 'shotRefreshAt',
};
/** Older gate breach approaches carried a level prefix (`l8-north-gate`). */
const legacyApproach = /^l8-(gate|south-gate|west-gate|north-gate|north-side|north-attack)$/;
function migrateInfectedState(infected: Record<string, unknown>): Record<string, unknown> {
  const renamed = Object.keys(infected).some(
    k => Object.hasOwn(renamedInfectedKeys, k) && !Object.hasOwn(infected, renamedInfectedKeys[k]),
  );
  const approach = typeof infected.breachApproach === 'string' ? legacyApproach.exec(infected.breachApproach) : null;
  if (!renamed && !approach) return infected;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(infected)) {
    const next =
      Object.hasOwn(renamedInfectedKeys, key) && !Object.hasOwn(infected, renamedInfectedKeys[key]) ? renamedInfectedKeys[key] : key;
    out[next] = value;
  }
  if (approach) out.breachApproach = approach[1];
  return out;
}
/** Saved infected bodies (mid-level resume records) under their current state keys (`renamedInfectedKeys`). */
function migrateInfectedBodies(raw: unknown): unknown {
  if (Array.isArray(raw)) {
    let out: unknown[] | undefined;
    raw.forEach((value, i) => {
      const next = migrateInfectedBodies(value);
      if (next !== value) (out ??= [...raw])[i] = next;
    });
    return out ?? raw;
  }
  if (!record(raw)) return raw;
  let out: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(raw)) {
    const next = migrateInfectedBodies(value);
    if (next !== value) (out ??= { ...raw })[key] = next;
  }
  const infected = (out ?? raw).infected;
  if (record(infected)) {
    const next = migrateInfectedState(infected);
    if (next !== infected) (out ??= { ...raw }).infected = next;
  }
  return out ?? raw;
}
/** v0 renamed level; v2 persists completion before navigation. Existing v1 aftermath is retained; absent records keep level defaults. */
export function migrate(raw: unknown): unknown {
  raw = migrateInfectedBodies(raw);
  // Older saves may carry a now-retired desktop control choice. Keep them loadable, but
  // discard the field so every subsequent save has only the supported control scheme.
  if (record(raw) && record(raw.settings) && Object.hasOwn(raw.settings, 'controlMode')) {
    const settings = { ...raw.settings };
    delete settings.controlMode;
    raw = { ...raw, settings };
  }
  if (record(raw) && raw.version === 0) {
    const { level, ...rest } = raw;
    raw = { ...rest, version: 1, unlockedLevel: level };
  }
  if (record(raw) && raw.version === 1) raw = { ...raw, version: 2 };
  raw = dropLegacyL3Weapons(raw);
  if (record(raw) && raw.cureResume !== undefined) {
    let resume = raw.cureResume;
    if (record(resume)) {
      resume = { ...resume };
      for (const key of ['current', 'checkpoint']) {
        const checkpoint = (resume as Record<string, unknown>)[key];
        if (record(checkpoint) && record(checkpoint.arsenal)) {
          const arsenal = checkpoint.arsenal;
          const entities = Array.isArray(checkpoint.entities)
            ? checkpoint.entities.map(entity => {
                if (!record(entity) || !record(entity.weapons)) return entity;
                const weapons = { ...entity.weapons };
                for (const side of ['LEFT', 'RIGHT']) {
                  const state = weapons[side];
                  if (record(state) && Array.isArray(state.rack)) {
                    let hasMolotov = state.rack.some(slot => record(slot) && slot.id === 'weapon.molotov');
                    state.rack = state.rack.flatMap(slot => {
                      if (!record(slot) || slot.id !== 'weapon.flashbang') return [slot];
                      if (hasMolotov) return [];
                      hasMolotov = true;
                      return [{ ...slot, id: 'weapon.molotov' }];
                    });
                  }
                }
                return { ...entity, weapons };
              })
            : checkpoint.entities;
          (resume as Record<string, unknown>)[key] = {
            ...checkpoint,
            entities,
            arsenal: {
              ...arsenal,
              ownedActions: swapFlashbang(arsenal.ownedActions),
              racks: record(arsenal.racks)
                ? { ...arsenal.racks, LEFT: swapFlashbang(arsenal.racks.LEFT), RIGHT: swapFlashbang(arsenal.racks.RIGHT) }
                : arsenal.racks,
            },
          };
        }
      }
    }
    raw = { ...raw, cureResume: resumeCodec().migrate(resume) };
  }
  // Retired pre-finale breakdown saves retain their position, roster and zero durability.
  if (
    record(raw) &&
    raw.unlockedLevel === 9 &&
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
  if (record(raw) && raw.completedLevels === 9 && raw.unlockedLevel === 9 && validCrash(raw.l9Crash) && strings(raw.ownedActions)) {
    const crash = raw.l9Crash as NonNullable<CampaignSave['l9Crash']>;
    if (crash.state.finished) {
      const transport = validTransport(raw.transport) ? (raw.transport as NonNullable<CampaignSave['transport']>) : null;
      const out = {
        ...raw,
        unlockedLevel: 10,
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
export function validateSave(raw: unknown): raw is CampaignSave {
  if (
    !record(raw) ||
    raw.version !== 2 ||
    !Number.isSafeInteger(raw.seed) ||
    !['female', 'male'].includes(String(raw.character)) ||
    !Number.isInteger(raw.unlockedLevel) ||
    Number(raw.unlockedLevel) < 1 ||
    Number(raw.unlockedLevel) > lastLevel ||
    !Number.isInteger(raw.completedLevels) ||
    Number(raw.completedLevels) < 0 ||
    Number(raw.completedLevels) > lastLevel ||
    (Number(raw.completedLevels) >= Number(raw.unlockedLevel) &&
      !(Number(raw.completedLevels) >= 6 && Number(raw.unlockedLevel) >= Number(raw.completedLevels)))
  )
    return false;
  if (raw.difficulty !== undefined && !['simple', 'hard'].includes(String(raw.difficulty))) return false;
  if (
    !strings(raw.ownedActions) ||
    (raw.crossingHandover === undefined && (!raw.ownedActions.includes('weapon.fists') || !raw.ownedActions.includes('weapon.kick'))) ||
    raw.ownedActions.some(id => !Object.hasOwn(catalog, id)) ||
    !strings(raw.upgrades) ||
    raw.upgrades.some(id => !Object.hasOwn(upgrades, id)) ||
    !record(raw.racks) ||
    !strings(raw.racks.LEFT) ||
    !strings(raw.racks.RIGHT) ||
    !record(raw.settings) ||
    !record(raw.usage)
  )
    return false;
  const save = raw as unknown as CampaignSave;
  // A scripted loss may leave a known historical selection; loadout restoration resolves and logs its fallback.
  if (raw.selectedAction !== undefined && (typeof raw.selectedAction !== 'string' || !Object.hasOwn(catalog, raw.selectedAction)))
    return false;
  if (save.completedLevels >= 9 && !save.crossingHandover) return false;
  if (raw.crossingHandover !== undefined) {
    const h = raw.crossingHandover;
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
      save.completedLevels < 9 ||
      save.unlockedLevel !== 10 ||
      save.l9Crash ||
      save.transport ||
      save.pending ||
      !(save.ownedActions.includes('weapon.fists') || save.ownedActions.includes('weapon.fire-axe'))
    )
      return false;
  }

  if (!validRacks(save, save.racks, save.unlockedLevel, true) || save.upgrades.length !== Math.min(5, save.completedLevels) * 2)
    return false;
  const expectedLevel = save.completedLevels + (save.pending?.phase === 'unlock' || save.pending?.phase === 'cards' ? 2 : 1);
  // A finished L6 save written before L7 existed keeps unlockedLevel 6; every later completion unlocks the next level.
  if (save.unlockedLevel !== Math.min(lastLevel, expectedLevel) && !(save.completedLevels === 6 && save.unlockedLevel === 6)) return false;
  for (const [key, value] of Object.entries(save.settings)) {
    if (key === 'textSize') {
      if (![1, 1.25, 1.5].includes(value as number)) return false;
      continue;
    }
    const enums: Record<string, string[]> = {
      gore: ['Off', 'Reduced', 'Full'],
      quality: ['high', 'low', 'auto'],
      aimAssist: ['Off', 'Low', 'Default', 'High'],
    };
    if (
      Object.hasOwn(enums, key)
        ? !enums[key].includes(String(value))
        : ![
            'cameraShake',
            'flashReduction',
            'muted',
            'captions',
            'noiseRings',
            'mono',
            'haptics',
            'tinnitus',
            'bloom',
            'cheapDof',
            'vfx',
            'colorblind',
            'slowMotion',
          ].includes(key) || typeof value !== 'boolean'
    )
      return false;
  }
  if (
    Object.entries(save.usage).some(
      ([id, n]) => (!Object.hasOwn(catalog, id) && !Object.hasOwn(mountedActions, id)) || !Number.isSafeInteger(n) || n < 0,
    )
  )
    return false;
  if (save.world?.infectionCleared !== undefined) {
    const cleared = save.world.infectionCleared;
    if (
      !record(cleared) ||
      cleared.level !== 10 ||
      !Number.isSafeInteger(cleared.releasedAt) ||
      cleared.releasedAt < 0 ||
      (cleared.epilogueSeen !== undefined && typeof cleared.epilogueSeen !== 'boolean')
    )
      return false;
  }
  if (save.cureResume !== undefined) {
    const resume = save.cureResume;
    if (
      !record(resume) ||
      (resume.cameraZoom !== undefined &&
        (!Number.isFinite(resume.cameraZoom) || resume.cameraZoom < 0.5 || resume.cameraZoom > rocketZoomLimit))
    )
      return false;
    if (
      save.unlockedLevel !== 10 ||
      !save.crossingHandover ||
      !resumeCodec().valid(resume.current) ||
      !resumeCodec().valid(resume.checkpoint) ||
      resume.current.state.checkpoint !== resume.checkpoint.state.checkpoint ||
      JSON.stringify(resume.current.arsenal) !== JSON.stringify({ ownedActions: save.ownedActions, racks: save.racks })
    )
      return false;
  }
  if (save.l9Crash !== undefined && !validCrash(save.l9Crash)) return false;
  if (save.transport !== undefined && !validTransport(save.transport)) return false;
  if (
    save.world !== undefined &&
    (!record(save.world) || worldExtras(save.world).length > 0 || (save.world.L1 !== undefined && !validAftermath(save.world.L1)))
  )
    return false;
  if (
    save.shelterEntry !== undefined &&
    (!save.shelterEntry || ![save.shelterEntry.x, save.shelterEntry.z, save.shelterEntry.yaw].every(Number.isFinite))
  )
    return false;
  if (
    save.stationOccupants !== undefined &&
    (!Array.isArray(save.stationOccupants) ||
      save.stationOccupants.length < 20 ||
      save.stationOccupants.length > 30 ||
      !save.stationOccupants.every(validCivilian) ||
      new Set(save.stationOccupants.map(e => e.id)).size !== save.stationOccupants.length)
  )
    return false;
  if (
    save.survivors !== undefined &&
    (!strings(save.survivors) || save.survivors.some(k => !['dale', 'rosa', 'okafor', 'mia', 'sam'].includes(k)))
  )
    return false;
  if (save.rescuedSurvivors !== undefined) {
    if (!Array.isArray(save.rescuedSurvivors) || save.rescuedSurvivors.length > 5 || !save.rescuedSurvivors.every(validCivilian))
      return false;
    if (!save.rescuedSurvivors.every(e => save.survivors?.includes(e.civilian!.survivor?.key ?? ''))) return false;
    const people = [...(save.stationOccupants ?? []), ...save.rescuedSurvivors];
    if (new Set(people.map(e => e.id)).size !== people.length) return false;
  }
  if (
    save.results !== undefined &&
    (!record(save.results) ||
      Object.entries(save.results).some(
        ([id, result]) =>
          !/^L(?:[1-9]|10)$/.test(id) ||
          !record(result) ||
          !['time', 'kills', 'knockdowns', 'damage', 'deaths', 'rescued'].every(
            k => typeof result[k] === 'number' && Number.isFinite(result[k]) && Number(result[k]) >= 0,
          ) ||
          !strings(result.optionalObjectives) ||
          (result.survivors !== undefined && !strings(result.survivors)),
      ))
  )
    return false;
  const history = [...save.ownedActions, ...(save.crossingHandover?.lostWeapons ?? [])];
  const prefix = { ...save, ownedActions: history, upgrades: [] as string[] };
  for (const id of save.upgrades) {
    if (
      !upgrades[id].prerequisites.every(p => meetsPrerequisite(prefix, p)) ||
      (upgrades[id].weapon && !history.includes(upgrades[id].weapon!)) ||
      (upgrades[id].grant && !history.includes(upgrades[id].grant!))
    )
      return false;
    prefix.upgrades.push(id);
  }
  if (save.completedLevels >= 6 && save.pending) return false;
  if (save.pending) {
    const p = save.pending;
    if (
      !record(p) ||
      !Number.isInteger(p.level) ||
      p.level < 1 ||
      p.level > 5 ||
      !['unlock', 'cards', 'racks'].includes(p.phase) ||
      !strings(p.cards) ||
      p.cards.some(id => !Object.hasOwn(upgrades, id)) ||
      save.unlockedLevel !== p.level + 1
    )
      return false;
    if (p.phase === 'racks') {
      if (save.completedLevels !== p.level || p.cards.length !== 3 || p.cards.filter(id => save.upgrades.includes(id)).length !== 2)
        return false;
    } else if (
      save.completedLevels !== p.level - 1 ||
      p.cards.length !== (p.phase === 'cards' ? 3 : 0) ||
      p.cards.some(id => !eligible(save, upgrades[id]))
    )
      return false;
  }
  return true;
}
const compressedPrefix = 'minor-incident.gzip1:';
const checkpointPrefix = 'minor-incident.checkpoint1:';
/** A checkpoint event captures the same live and retry snapshot. Persist one
 * copy synchronously, without deflating both copies in the gameplay frame. */
function checkpointRecord(save: CampaignSave): string | undefined {
  if (!save.cureResume) return;
  const { cureResume, ...campaign } = save;
  const { current, checkpoint, ...view } = cureResume;
  const snapshot = JSON.stringify(current);
  if (snapshot.length < 32768 || (current !== checkpoint && snapshot !== JSON.stringify(checkpoint))) return;
  return `${checkpointPrefix}[${JSON.stringify(campaign)},${JSON.stringify(view)},${snapshot}]`;
}
/** Keep small/legacy saves readable; full finale snapshots need lossless storage compression.
 * Binary strings are valid localStorage values and avoid base64's extra size. */
export function encodeSave(save: CampaignSave): string {
  const text = JSON.stringify(save);
  return text.length < 65536 ? text : compressedPrefix + strFromU8(gzipSync(strToU8(text), { level: 1, mtime: 0 }), true);
}
export function decodeSave(text: string | null): SaveResult {
  if (text === null) return { status: 'empty' };
  try {
    if (text.startsWith(compressedPrefix)) text = strFromU8(gunzipSync(strToU8(text.slice(compressedPrefix.length), true)));
    let raw: unknown;
    if (text.startsWith(checkpointPrefix)) {
      const parts: unknown = JSON.parse(text.slice(checkpointPrefix.length));
      if (!Array.isArray(parts) || parts.length !== 3 || !parts.every(record)) throw new Error('Invalid checkpoint record');
      const [campaign, view, current] = parts;
      raw = { ...campaign, cureResume: { ...view, current, checkpoint: structuredClone(current) } };
    } else raw = JSON.parse(text);
    const save = migrate(raw);
    if (validateSave(save)) return { status: 'ok', save: structuredClone(save) };
    // A mid-level resume record written by an older build (e.g. L10 steps renamed in batch 60) must never cost the
    // whole campaign. Drop only the mid-level record; the player keeps gear, upgrades and progress and restarts that level.
    const salvaged = salvage(save);
    return salvaged
      ? { status: 'ok', save: structuredClone(salvaged.save), dropped: salvaged.dropped }
      : { status: 'error', message: SAVE_ERROR };
  } catch {
    return { status: 'error', message: SAVE_ERROR };
  }
}
/** Mid-level records that can be discarded without touching campaign progress (the level restarts from its start). */
const resumeRecords = ['cureResume', 'l9Crash', 'transport'] as const;
function salvage(raw: unknown): { save: CampaignSave; dropped: string[] } | null {
  if (!record(raw) || !resumeRecords.some(k => raw[k] !== undefined)) return null;
  const copy: Record<string, unknown> = { ...raw },
    dropped: string[] = [];
  for (const key of resumeRecords) {
    if (copy[key] === undefined) continue;
    delete copy[key];
    dropped.push(key);
    if (validateSave(copy)) return { save: copy as unknown as CampaignSave, dropped };
  }
  return null;
}
/** Options.js delegates persistence to Audio.js (Bruno Simon, MIT): restore/store at the browser boundary.
 * Injected storage keeps migration/validation testable without DOM or a singleton. */
export class SaveStore {
  constructor(
    private readonly storage: {
      getItem(key: string): string | null;
      setItem(key: string, value: string): void;
      removeItem(key: string): void;
    },
  ) {}
  load(): SaveResult {
    try {
      return decodeSave(this.storage.getItem(SAVE_KEY));
    } catch {
      return { status: 'error', message: SAVE_ERROR };
    }
  }
  write(save: CampaignSave): boolean {
    if (!validateSave(save)) throw new Error('Invalid campaign save');
    try {
      const checkpoint = checkpointRecord(save);
      if (checkpoint) {
        try {
          this.storage.setItem(SAVE_KEY, checkpoint);
          return true;
        } catch {
          /* A smaller storage quota still gets the lossless gzip record. */
        }
      }
      this.storage.setItem(SAVE_KEY, encodeSave(save));
      return true;
    } catch {
      return false;
    }
  }
  clear(): boolean {
    try {
      this.storage.removeItem(SAVE_KEY);
      return true;
    } catch {
      return false;
    }
  }
}
