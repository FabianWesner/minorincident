import { corgiArchetype } from '../../data/npcs';
import { vehicleTraits } from '../../data/vehicles';
import { gzipSync, gunzipSync, strFromU8, strToU8 } from 'three/addons/libs/fflate.module.js';
import { isLevelId, levelPackage, levelPackages } from '../level/levelRegistry';
import { rocketZoomLimit } from '../../data/cameraFraming';
import { catalog, mountedActions } from '../../data/actions/catalog';
import { upgrades } from '../../data/upgrades';
import { eligible, lostWeapons, meetsPrerequisite, rewardLevels, resumableLevel, validRacks, type CampaignSave } from './Campaign';
import { lastLevel, previousLevel, isAfter, isAtOrAfter, type LevelId, type CarriedActorView } from '../level/level';
import { unlockedAfter } from './campaignBoundary';
import { storedCampaign, runtimeCampaign } from './levelNumberCodec';
import type { EntitySnapshot } from '../world/types';
import { currentTimeOfDay } from '../../data/timeOfDay';
import { missionStatKeys } from '../missions/types';
import { foldSharedLegacyHandover } from './legacyHandover';
export const SAVE_KEY = 'minor-incident.campaign';
/** The saved level owns the codec for its mid-level checkpoint. */
function resumeCodec(id: LevelId): NonNullable<import('../level/level').LevelCampaign['resume']> {
  const codec = levelPackage(id)?.campaign.resume;
  if (!codec) throw new Error('No level package owns the campaign resume');
  return codec;
}
export const SAVE_ERROR = 'Save could not be loaded';
/** The keys a saved world record may carry (the aftermath and the cleared infection). */
// eslint-disable-next-line level/no-level-identity -- the saved record's key (written by players' saves; renaming breaks them)
const worldKeys: Readonly<Record<keyof NonNullable<CampaignSave['world']>, true>> = { L1: true, infectionCleared: true };
/** Keys of a saved world record other than the known ones. */
function worldExtras(world: NonNullable<CampaignSave['world']>): string[] {
  return Object.keys(world).filter(k => !Object.hasOwn(worldKeys, k));
}
export type SaveResult =
  | { status: 'empty' }
  | { status: 'ok'; save: CampaignSave; dropped?: string[] }
  | { status: 'error'; message: string };
export const isSaveRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isSaveStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(s => typeof s === 'string') && new Set(v).size === v.length;
/** Bounded carryover records preserve the people, rather than respawning replacements. */
export function validCivilian(e: unknown): e is EntitySnapshot {
  if (!isSaveRecord(e) || !isSaveRecord(e.transform) || !isSaveRecord(e.health) || !isSaveRecord(e.civilian) || !isSaveRecord(e.appearance))
    return false;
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
/** The courier's own moves (bare hands, kick): every campaign owns them. */
const courierMoves = Object.values(catalog)
  .filter(def => def.bareHands || def.kick)
  .map(def => def.id);
/** Retired actions in old saves and the action that replaces them. */
const renamedActions: Readonly<Record<string, string>> = { 'weapon.flashbang': 'weapon.molotov' };
const renamed = (id: unknown): string | undefined => (typeof id === 'string' ? renamedActions[id] : undefined);
/** No level grants an SMG or hunting rifle (the handgun is the only firearm) before the level named here (the hunting rifle is a
 * legitimate farm discovery from L10). Old saves hold `to` instead; the pending reward drops its retired weapon choice flag. */
const retiredWeaponMigrations: Readonly<Record<string, { to: string; minimumUnlockedLevel?: LevelId }>> = {
  'weapon.smg': { to: 'weapon.handgun' },
  'weapon.hunting-rifle': { to: 'weapon.handgun', minimumUnlockedLevel: lastLevel() },
};
function migrateRetiredWeapons(raw: unknown): unknown {
  if (!isSaveRecord(raw) || !Array.isArray(raw.ownedActions)) return raw;
  const retired = (id: unknown): string | undefined => {
    const legacy = Object.hasOwn(retiredWeaponMigrations, String(id)) ? retiredWeaponMigrations[String(id)] : undefined;
    return legacy &&
      !(
        legacy.minimumUnlockedLevel !== undefined &&
        isLevelId(raw.unlockedLevel) &&
        isAtOrAfter(raw.unlockedLevel, legacy.minimumUnlockedLevel)
      )
      ? legacy.to
      : undefined;
  };
  const swap = (ids: unknown): unknown => (Array.isArray(ids) ? [...new Set(ids.map(id => renamed(id) ?? retired(id) ?? id))] : ids);
  const owned = swap(raw.ownedActions) as string[],
    out: Record<string, unknown> = { ...raw, ownedActions: owned };
  const selected = renamed(raw.selectedAction) ?? (typeof raw.selectedAction === 'string' ? retired(raw.selectedAction) : undefined);
  if (selected) out.selectedAction = selected;
  if (isSaveRecord(raw.racks)) out.racks = { ...raw.racks, LEFT: swap(raw.racks.LEFT), RIGHT: swap(raw.racks.RIGHT) };
  if (isSaveRecord(raw.pending)) {
    const pending = { ...raw.pending };
    delete pending.weaponChosen;
    out.pending = pending;
  }
  return out;
}
const swapFlashbang = (ids: unknown): unknown => (Array.isArray(ids) ? [...new Set(ids.map(id => renamed(id) ?? id))] : ids);
/** The transport handover is an exact live roster, not a set of visual seat placeholders. */
export function validTransport(raw: unknown): boolean {
  if (
    !isSaveRecord(raw) ||
    !Number.isSafeInteger(raw.tick) ||
    Number(raw.tick) < 0 ||
    typeof raw.infiniteCharges !== 'boolean' ||
    !isSaveRecord(raw.vehicle) ||
    !Array.isArray(raw.occupants)
  )
    return false;
  const validTransportActor = (e: unknown): e is EntitySnapshot => {
    if (!isSaveRecord(e) || !isSaveRecord(e.transform) || !isSaveRecord(e.health)) return false;
    const transform = e.transform,
      health = e.health;
    const view: CarriedActorView = {
      archetype: typeof e.archetype === 'string' ? e.archetype : '',
      health: { current: Number(health.current), max: Number(health.max) },
      ...(isSaveRecord(e.vehicle) ? { vehicle: e.vehicle } : {}),
    };
    return (
      Number.isSafeInteger(e.id) &&
      Number(e.id) > 0 &&
      ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite(transform[k])) &&
      Number.isFinite(health.current) &&
      Number.isFinite(health.max) &&
      Number(health.max) > 0 &&
      (Number(health.current) > 0 ||
        (Number(health.current) === 0 && levelPackages().some(p => p.campaign.admitsZeroHealthTransportActor?.(view) ?? false))) &&
      Number(health.current) <= Number(health.max)
    );
  };
  const vehicle = raw.vehicle;
  if (
    !validTransportActor(vehicle) ||
    !vehicleTraits(String(vehicle.archetype))?.armoured ||
    !isSaveRecord(vehicle.vehicle) ||
    vehicle.vehicle.driver !== 1 ||
    !Array.isArray(vehicle.vehicle.passengers) ||
    !raw.occupants.every(validTransportActor)
  )
    return false;
  const ids = new Set(raw.occupants.map(e => e.id));
  return (
    ids.size === raw.occupants.length &&
    ids.has(1) &&
    !ids.has(vehicle.id) &&
    vehicle.vehicle.passengers.length === ids.size - 1 &&
    vehicle.vehicle.passengers.every(p => isSaveRecord(p) && p.phase === 'seated' && p.id !== 1 && ids.has(p.id)) &&
    new Set(vehicle.vehicle.passengers.map(p => p.id)).size === vehicle.vehicle.passengers.length
  );
}
/** Companion identity is carried independently of the sheltered human roster. */
export function validCorgi(raw: unknown): boolean {
  if (!isSaveRecord(raw) || !isSaveRecord(raw.companion) || !isSaveRecord(raw.health) || !isSaveRecord(raw.transform)) return false;
  const pose = raw.transform,
    companion = raw.companion;
  return (
    Number.isSafeInteger(raw.id) &&
    Number(raw.id) > 1 &&
    raw.archetype === corgiArchetype &&
    raw.kind === 'companion' &&
    ['x', 'y', 'z', 'yaw'].every(k => Number.isFinite(pose[k])) &&
    Number(raw.health.current) > 0 &&
    Number(raw.health.current) <= Number(raw.health.max) &&
    Array.isArray(companion.path) &&
    ['courage', 'until', 'barkAt', 'hurtAt'].every(k => Number.isFinite(companion[k]))
  );
}
/** Infected state keys renamed since saves were written: the human brain was `l1`, level-named fields became neutral. */
/* eslint-disable level/no-level-identity -- the old key names are what older saves contain */
const renamedInfectedKeys: Readonly<Record<string, string>> = {
  l1: 'human',
  l8ShotRefreshAt: 'shotRefreshAt',
  cureRegion: 'encounterRegion',
};
/** Civilian state keys renamed since saves were written: the panic layer was `l1`, an enclosure animal `zooAnimal`. */
const renamedCivilianKeys: Readonly<Record<string, string>> = { l1: 'panic', zooAnimal: 'enclosureAnimal' };
/* eslint-enable level/no-level-identity */
/** `state` with its old keys under their current names (`renames`); the same object when nothing is renamed. */
function renameKeys(state: Record<string, unknown>, renames: Readonly<Record<string, string>>): Record<string, unknown> {
  const renamed = (key: string) => Object.hasOwn(renames, key) && !Object.hasOwn(state, renames[key]);
  if (!Object.keys(state).some(renamed)) return state;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) out[renamed(key) ? renames[key] : key] = value;
  return out;
}
function migrateInfectedState(infected: Record<string, unknown>): Record<string, unknown> {
  return renameKeys(infected, renamedInfectedKeys);
}
/** Body state (combat/bodyState) v1. Saves before it carry only the old crawler flag (`infected.legLost`, both legs);
 * a record of an unknown shape is dropped rather than misread. */
export function migrateBodyState(body: unknown, infected: unknown): unknown {
  if (isSaveRecord(body)) return body.v === 1 && Array.isArray(body.missing) && Array.isArray(body.wounds) ? body : undefined;
  if (body === undefined && isSaveRecord(infected) && infected.legLost === true) return { v: 1, missing: ['legL', 'legR'], wounds: [] };
  return body;
}
/** Saved bodies (mid-level resume records) under their current state keys (`renamedInfectedKeys`, `renamedCivilianKeys`). */
function migrateSavedBodies(raw: unknown): unknown {
  if (Array.isArray(raw)) {
    let out: unknown[] | undefined;
    raw.forEach((value, i) => {
      const next = migrateSavedBodies(value);
      if (next !== value) (out ??= [...raw])[i] = next;
    });
    return out ?? raw;
  }
  if (!isSaveRecord(raw)) return raw;
  let out: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(raw)) {
    const next = migrateSavedBodies(value);
    if (next !== value) (out ??= { ...raw })[key] = next;
  }
  const infected = (out ?? raw).infected;
  if (isSaveRecord(infected)) {
    const next = migrateInfectedState(infected);
    if (next !== infected) (out ??= { ...raw }).infected = next;
  }
  // Entity records only (a kind and a transform): other saved records may use a `body` key of their own.
  const entity = typeof raw.kind === 'string' && isSaveRecord(raw.transform);
  const body = entity ? migrateBodyState((out ?? raw).body, (out ?? raw).infected) : (out ?? raw).body;
  if (body !== (out ?? raw).body) (out ??= { ...raw }).body = body;
  const civilian = (out ?? raw).civilian;
  if (isSaveRecord(civilian)) {
    let next = renameKeys(civilian, renamedCivilianKeys);
    if (next.routine === 'zoo') next = { ...next, routine: 'enclosure' };
    if (next !== civilian) (out ??= { ...raw }).civilian = next;
  }
  return out ?? raw;
}
/** Routine labels are serialized with civilians; migrate the former level-prefixed labels on loaded checkpoints. */
function migrateRoutineAnchors(resume: Record<string, unknown>): Record<string, unknown> {
  let out: Record<string, unknown> | undefined;
  /* eslint-disable level/no-level-id-literal -- these legacy labels must remain recognizable while migrating saved schedules. */
  const renamed: Record<string, string> = {
    'l1/walk': 'civ/walk',
    'l1/look': 'civ/look',
    'l1/chat': 'civ/chat',
    'l1/seat': 'civ/seat',
    'l1/flowers': 'civ/flowers',
    'l2/haven': 'civ/haven',
  };
  /* eslint-enable level/no-level-id-literal */
  for (const key of ['current', 'checkpoint']) {
    const checkpoint = resume[key];
    if (!isSaveRecord(checkpoint) || !Array.isArray(checkpoint.entities)) continue;
    let changed = false;
    const entities = checkpoint.entities.map(entity => {
      if (!isSaveRecord(entity) || !isSaveRecord(entity.civilian) || !Array.isArray(entity.civilian.schedule)) return entity;
      const schedule = entity.civilian.schedule.map(item => {
        if (!isSaveRecord(item) || typeof item.anchor !== 'string' || !renamed[item.anchor]) return item;
        changed = true;
        return { ...item, anchor: renamed[item.anchor] };
      });
      return changed ? { ...entity, civilian: { ...entity.civilian, schedule } } : entity;
    });
    if (changed) (out ??= { ...resume })[key] = { ...checkpoint, entities };
  }
  return out ?? resume;
}
/** A resume record whose saved mission states carry a lighting preset under its former name, renamed (same object otherwise). */
function migrateResumeLighting(resume: Record<string, unknown>): Record<string, unknown> {
  let out: Record<string, unknown> | undefined;
  for (const key of ['current', 'checkpoint']) {
    const checkpoint = resume[key];
    if (!isSaveRecord(checkpoint) || !isSaveRecord(checkpoint.state)) continue;
    const timeOfDay = currentTimeOfDay(checkpoint.state.timeOfDay);
    if (timeOfDay !== checkpoint.state.timeOfDay)
      (out ??= { ...resume })[key] = { ...checkpoint, state: { ...checkpoint.state, timeOfDay } };
  }
  return out ?? resume;
}
/** v0 renamed level; v2 persists completion before navigation; v3 checkpoint seams are their owners' plain state, migrated by
 * the owning level's resume codec or checkpoint seam. Existing v1 aftermath is retained; absent records keep level defaults. */
export function migrate(raw: unknown): unknown {
  raw = migrateSavedBodies(raw);
  // Older saves may carry a now-retired desktop control choice. Keep them loadable, but
  // discard the field so every subsequent save has only the supported control scheme.
  if (isSaveRecord(raw) && isSaveRecord(raw.settings) && Object.hasOwn(raw.settings, 'controlMode')) {
    const settings = { ...raw.settings };
    delete settings.controlMode;
    raw = { ...raw, settings };
  }
  // PO 2026-12-17 removed the Hard difficulty: older saves may carry `difficulty` ('simple' or 'hard'). Keep them
  // loadable and drop the field silently; every campaign plays the one regular mode.
  if (isSaveRecord(raw) && Object.hasOwn(raw, 'difficulty')) {
    const rest = { ...raw };
    delete rest.difficulty;
    raw = rest;
  }
  // Older saves used the finale-specific field name; keep their resume record.
  if (isSaveRecord(raw) && Object.hasOwn(raw, 'cureResume')) {
    const { cureResume, ...rest } = raw;
    raw = { ...rest, levelResume: rest.levelResume ?? cureResume };
  }
  if (isSaveRecord(raw) && raw.version === 0) {
    const { level, ...rest } = raw;
    raw = { ...rest, version: 1, unlockedLevel: level };
  }
  if (isSaveRecord(raw) && raw.version === 1) raw = { ...raw, version: 2 };
  if (isSaveRecord(raw) && raw.version === 2) raw = { ...raw, version: 3 };
  if (isSaveRecord(raw)) raw = runtimeCampaign(raw);
  raw = migrateRetiredWeapons(raw);
  for (const level of levelPackages()) {
    const own = level.campaign.saveRecord;
    if (own?.migrate && isSaveRecord(raw)) raw = own.migrate(raw);
  }
  if (isSaveRecord(raw)) raw = foldSharedLegacyHandover(raw);
  if (isSaveRecord(raw) && raw.levelResume !== undefined) {
    let resume = raw.levelResume;
    if (isSaveRecord(resume)) {
      resume = { ...migrateRoutineAnchors(migrateResumeLighting(resume)) };
      for (const key of ['current', 'checkpoint']) {
        const checkpoint = (resume as Record<string, unknown>)[key];
        if (isSaveRecord(checkpoint) && isSaveRecord(checkpoint.arsenal)) {
          const arsenal = checkpoint.arsenal;
          const entities = Array.isArray(checkpoint.entities)
            ? checkpoint.entities.map(entity => {
                if (!isSaveRecord(entity) || !isSaveRecord(entity.weapons)) return entity;
                const weapons = { ...entity.weapons };
                for (const side of ['LEFT', 'RIGHT']) {
                  const state = weapons[side];
                  if (isSaveRecord(state) && Array.isArray(state.rack)) {
                    const present = new Set(state.rack.flatMap(slot => (isSaveRecord(slot) ? [slot.id] : [])));
                    state.rack = state.rack.flatMap(slot => {
                      const to = isSaveRecord(slot) ? renamed(slot.id) : undefined;
                      if (!to) return [slot];
                      if (present.has(to)) return [];
                      present.add(to);
                      return [{ ...slot, id: to }];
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
              racks: isSaveRecord(arsenal.racks)
                ? { ...arsenal.racks, LEFT: swapFlashbang(arsenal.racks.LEFT), RIGHT: swapFlashbang(arsenal.racks.RIGHT) }
                : arsenal.racks,
            },
          };
        }
      }
    }
    const resumeId = (resume as Record<string, unknown>).level;
    const level = isLevelId(resumeId)
      ? resumeId
      : (resumableLevel(raw as unknown as CampaignSave) ?? (isLevelId(raw.unlockedLevel) ? raw.unlockedLevel : undefined));
    if (!level) throw new Error('Resume record has no owning level');
    resume = { ...(resume as Record<string, unknown>), level };
    raw = { ...raw, levelResume: resumeCodec(level).migrate(resume) };
  }
  return raw;
}
export function validateSave(raw: unknown): raw is CampaignSave {
  if (
    !isSaveRecord(raw) ||
    raw.version !== 3 ||
    !Number.isSafeInteger(raw.seed) ||
    !['female', 'male'].includes(String(raw.character)) ||
    !isLevelId(raw.unlockedLevel) ||
    !(raw.completedThrough === null || isLevelId(raw.completedThrough))
  )
    return false;
  if (
    !isSaveStringArray(raw.ownedActions) ||
    (lostWeapons(raw as unknown as CampaignSave) === undefined && courierMoves.some(id => !(raw.ownedActions as string[]).includes(id))) ||
    raw.ownedActions.some(id => !Object.hasOwn(catalog, id)) ||
    !isSaveStringArray(raw.upgrades) ||
    raw.upgrades.some(id => !Object.hasOwn(upgrades, id)) ||
    !isSaveRecord(raw.racks) ||
    !isSaveStringArray(raw.racks.LEFT) ||
    !isSaveStringArray(raw.racks.RIGHT) ||
    !isSaveRecord(raw.settings) ||
    !isSaveRecord(raw.usage)
  )
    return false;
  const save = raw as unknown as CampaignSave;
  // A scripted loss may leave a known historical selection; loadout restoration resolves and logs its fallback.
  if (raw.selectedAction !== undefined && (typeof raw.selectedAction !== 'string' || !Object.hasOwn(catalog, raw.selectedAction)))
    return false;
  if (
    !validRacks(save, save.racks, save.unlockedLevel, true) ||
    save.upgrades.length !==
      rewardLevels().filter(id => save.completedThrough !== null && isAtOrAfter(save.completedThrough, id)).length * 2
  )
    return false;
  const afterCompleted = unlockedAfter(save.completedThrough);
  const expectedLevel = save.pending?.phase === 'unlock' || save.pending?.phase === 'cards' ? unlockedAfter(afterCompleted) : afterCompleted;
  if (save.unlockedLevel !== expectedLevel) return false;
  if (!validSettings(save) || !validProgressRecords(save)) return false;
  if (!levelPackages().every(p => (p.campaign.saveRecord?.valid(save) ?? true) && (p.campaign.validSave?.(save) ?? true))) return false;
  if (save.transport !== undefined && !validTransport(save.transport)) return false;
  if (save.arrivingGroup !== undefined && !validArrivingGroup(save.arrivingGroup)) return false;
  if (save.world !== undefined && (!isSaveRecord(save.world) || worldExtras(save.world).length > 0)) return false;
  return validResultsAndUpgrades(save) && validPending(save);
}
function validArrivingGroup(value: unknown): value is NonNullable<CampaignSave['arrivingGroup']> {
  if (!isSaveRecord(value) || typeof value.from !== 'string' || !isLevelId(value.from) || !Array.isArray(value.survivors)) return false;
  return value.survivors.every(validCivilian) && new Set(value.survivors.map(actor => actor.id)).size === value.survivors.length;
}
/** Every setting is a known flag, enum value or text size. */
function validSettings(save: CampaignSave): boolean {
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
  return true;
}
/** Usage counters, the cleared-infection record and the mid-level resume (of the unlocked level, its `campaign.resume`). */
function validProgressRecords(save: CampaignSave): boolean {
  if (
    Object.entries(save.usage).some(
      ([id, n]) => (!Object.hasOwn(catalog, id) && !Object.hasOwn(mountedActions, id)) || !Number.isSafeInteger(n) || n < 0,
    )
  )
    return false;
  if (save.world?.infectionCleared !== undefined) {
    const cleared = save.world.infectionCleared;
    if (
      !isSaveRecord(cleared) ||
      !isLevelId(cleared.level) ||
      !Number.isSafeInteger(cleared.releasedAt) ||
      cleared.releasedAt < 0 ||
      (cleared.epilogueSeen !== undefined && typeof cleared.epilogueSeen !== 'boolean')
    )
      return false;
  }
  if (save.levelResume !== undefined) {
    const resume = save.levelResume;
    if (
      !isSaveRecord(resume) ||
      (resume.cameraZoom !== undefined &&
        (!Number.isFinite(resume.cameraZoom) || resume.cameraZoom < 0.5 || resume.cameraZoom > rocketZoomLimit))
    )
      return false;
    if (
      !isLevelId(resume.level) ||
      !levelPackage(resume.level)?.campaign.resume ||
      !resumeCodec(resume.level).valid(resume.current) ||
      !resumeCodec(resume.level).valid(resume.checkpoint) ||
      resume.current.state.checkpoint !== resume.checkpoint.state.checkpoint ||
      JSON.stringify(resume.current.arsenal) !== JSON.stringify({ ownedActions: save.ownedActions, racks: save.racks })
    )
      return false;
  }
  return true;
}
/** Level results and the upgrade history (prerequisites, weapons and grants owned at pick time). */
function validResultsAndUpgrades(save: CampaignSave): boolean {
  if (
    save.results !== undefined &&
    (!isSaveRecord(save.results) ||
      Object.entries(save.results).some(
        ([id, result]) =>
          !isLevelId(id) ||
          !isSaveRecord(result) ||
          !missionStatKeys.map(key => result[key]).every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0) ||
          !isSaveStringArray(result.optionalObjectives),
      ))
  )
    return false;
  const history = [...save.ownedActions, ...(lostWeapons(save) ?? [])];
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
  return true;
}
/** A pending unlock/cards/racks step matches the completed and unlocked levels. */
function validPending(save: CampaignSave): boolean {
  const rewarded = rewardLevels();
  if (rewarded.every(level => save.completedThrough !== null && isAfter(save.completedThrough, level)) && save.pending) return false;
  if (save.pending) {
    const p = save.pending;
    if (
      !isSaveRecord(p) ||
      !isLevelId(p.level) ||
      !rewarded.includes(p.level) ||
      !['unlock', 'cards', 'racks'].includes(p.phase) ||
      !isSaveStringArray(p.cards) ||
      p.cards.some(id => !Object.hasOwn(upgrades, id)) ||
      previousLevel(save.unlockedLevel) !== p.level
    )
      return false;
    if (p.phase === 'racks') {
      if (save.completedThrough !== p.level || p.cards.length !== 3 || p.cards.filter(id => save.upgrades.includes(id)).length !== 2)
        return false;
    } else if (
      save.completedThrough !== (previousLevel(p.level) ?? null) ||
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
  if (!save.levelResume) return;
  const { levelResume, ...campaign } = save;
  const { current, checkpoint, ...view } = levelResume;
  const snapshot = JSON.stringify(current);
  if (snapshot.length < 32768 || (current !== checkpoint && snapshot !== JSON.stringify(checkpoint))) return;
  return `${checkpointPrefix}[${JSON.stringify(storedCampaign(campaign))},${JSON.stringify(view)},${snapshot}]`;
}
/** Keep small/legacy saves readable; full finale snapshots need lossless storage compression.
 * Binary strings are valid localStorage values and avoid base64's extra size. */
export function encodeSave(save: CampaignSave): string {
  return encodeText(JSON.stringify(storedCampaign(save)));
}
const encodeText = (text: string): string => (text.length < 65536 ? text : compressedRecord(gzipSync(strToU8(text), saveGzip)));
/** gzip options of a compressed record; the deferred writer compresses off the main thread with the same codec. */
export const saveGzip = { level: 1, mtime: 0 } as const;
const compressedRecord = (gz: Uint8Array): string => compressedPrefix + strFromU8(gz, true);
export function decodeSave(text: string | null): SaveResult {
  if (text === null) return { status: 'empty' };
  try {
    if (text.startsWith(compressedPrefix)) text = strFromU8(gunzipSync(strToU8(text.slice(compressedPrefix.length), true)));
    let raw: unknown;
    if (text.startsWith(checkpointPrefix)) {
      const parts: unknown = JSON.parse(text.slice(checkpointPrefix.length));
      if (!Array.isArray(parts) || parts.length !== 3 || !parts.every(isSaveRecord)) throw new Error('Invalid checkpoint record');
      const [campaign, view, current] = parts;
      raw = { ...campaign, levelResume: { ...view, current, checkpoint: structuredClone(current) } };
    } else raw = JSON.parse(text);
    const save = migrate(raw);
    if (validateSave(save)) return { status: 'ok', save: structuredClone(save) };
    // A mid-level resume record written by an older build (e.g. renamed steps) must never cost the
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
/** Latest level first: the finale resume, the levels' own records, then the carried transport. */
const resumeRecords = (): string[] => [
  'levelResume',
  ...levelPackages()
    .flatMap(p => (p.campaign.saveRecord?.key ? [p.campaign.saveRecord.key] : []))
    .reverse(),
  'transport',
];
function salvage(raw: unknown): { save: CampaignSave; dropped: string[] } | null {
  const keys = resumeRecords();
  if (!isSaveRecord(raw) || !keys.some(k => raw[k] !== undefined)) return null;
  const copy: Record<string, unknown> = { ...raw },
    dropped: string[] = [];
  for (const key of keys) {
    if (copy[key] === undefined) continue;
    delete copy[key];
    dropped.push(key);
    if (validateSave(copy)) return { save: copy as unknown as CampaignSave, dropped };
  }
  return null;
}
/** Host hooks for autosaves that must not persist inside the simulation frame (see `SaveStore.queue`). */
export interface DeferredSaveHost {
  /** Run the persist step after the current frame (idle callback or macrotask). */
  schedule(task: () => void): void;
  /** gzip `bytes` with `saveGzip` off the main thread (fflate's async worker); an error falls back to the synchronous codec. */
  compress?(bytes: Uint8Array, done: (error: unknown, gz?: Uint8Array) => void): void;
  /** A queued save was rejected or storage failed (the previous stored campaign stays untouched). */
  onError?(error: unknown): void;
}
/** Options.js delegates persistence to Audio.js (Bruno Simon, MIT): restore/store at the browser boundary.
 * Injected storage keeps migration/validation testable without DOM or a singleton. */
export class SaveStore {
  /** The newest save queued for the next deferred persist (latest wins: one write for several autosaves). */
  private queued: CampaignSave | null = null;
  /** A save whose compressed record is still being produced off the main thread. */
  private compressing: CampaignSave | null = null;
  /** Bumped by every persist; an async record only lands while it is still the newest one. */
  private generation = 0;
  constructor(
    private readonly storage: {
      getItem(key: string): string | null;
      setItem(key: string, value: string): void;
      removeItem(key: string): void;
    },
    private readonly deferred?: DeferredSaveHost,
  ) {}
  load(): SaveResult {
    this.flush();
    try {
      return decodeSave(this.storage.getItem(SAVE_KEY));
    } catch {
      return { status: 'error', message: SAVE_ERROR };
    }
  }
  /** Persist now (menus, settings, level completion). Supersedes anything queued or still compressing;
   * a rejected save changes nothing (the stored campaign and any pending autosave stay). */
  write(save: CampaignSave): boolean {
    if (!validateSave(save)) throw new Error('Invalid campaign save');
    this.queued = this.compressing = null;
    this.generation++;
    try {
      this.store(save);
      return true;
    } catch {
      return false;
    }
  }
  /** Mid-level autosave (story beats, checkpoints): validate, serialise and store after the current frame,
   * with the large record compressed off the main thread. Several autosaves before the persist step write
   * once, with the newest state. Without a deferred host this is `write`. The record format is unchanged. */
  queue(save: CampaignSave): boolean {
    if (!this.deferred) return this.write(save);
    const idle = !this.queued;
    this.queued = save;
    if (idle) this.deferred.schedule(() => this.persistQueued());
    return true;
  }
  /** True while a queued or compressing save has not reached storage yet. */
  get pending(): boolean {
    return !!(this.queued ?? this.compressing);
  }
  /** Synchronously persist whatever is queued or still compressing (page hide, before reading storage). */
  flush(): boolean {
    const save = this.queued ?? this.compressing;
    if (!save) return true;
    try {
      return this.write(save);
    } catch (error) {
      this.deferred?.onError?.(error);
      return false;
    }
  }
  /** The one record builder of `write` and the deferred persist: the checkpoint record (with the gzip fallback
   * for a smaller quota), else plain text, else gzip. `compressLarge` takes over a large text (off the main thread). */
  private store(save: CampaignSave, compressLarge?: (text: string) => void): void {
    const checkpoint = checkpointRecord(save);
    if (checkpoint) {
      try {
        this.storage.setItem(SAVE_KEY, checkpoint);
        return;
      } catch {
        /* A smaller storage quota still gets the lossless gzip record. */
      }
    }
    const text = JSON.stringify(storedCampaign(save));
    if (text.length >= 65536 && compressLarge) compressLarge(text);
    else this.storage.setItem(SAVE_KEY, encodeText(text));
  }
  private persistQueued(): void {
    const save = this.queued;
    if (!save) return;
    this.queued = null;
    const host = this.deferred!;
    try {
      if (!validateSave(save)) throw new Error('Invalid campaign save');
      // This newer state supersedes an older one still compressing, whichever path stores it.
      this.compressing = null;
      const generation = ++this.generation;
      this.store(
        save,
        host.compress &&
          (text => {
            this.compressing = save;
            host.compress!(strToU8(text), (error, gz) => {
              if (generation !== this.generation) return; // A newer write or persist already took over.
              this.compressing = null;
              try {
                this.storage.setItem(SAVE_KEY, error || !gz ? encodeText(text) : compressedRecord(gz));
              } catch (storageError) {
                host.onError?.(storageError);
              }
            });
          }),
      );
    } catch (error) {
      host.onError?.(error);
    }
  }
  clear(): boolean {
    this.queued = this.compressing = null;
    this.generation++;
    try {
      this.storage.removeItem(SAVE_KEY);
      return true;
    } catch {
      return false;
    }
  }
}
