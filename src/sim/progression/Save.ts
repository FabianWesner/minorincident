import { corgiArchetype } from '../../data/npcs';
import { vehicleTraits } from '../../data/vehicles';
import { gzipSync, gunzipSync, strFromU8, strToU8 } from 'three/addons/libs/fflate.module.js';
import { isLevelId, levelPackage, levelPackages } from '../level/levelRegistry';
import { rocketZoomLimit } from '../../data/cameraFraming';
import { catalog, mountedActions } from '../../data/actions/catalog';
import { upgrades } from '../../data/upgrades';
import { eligible, lostWeapons, meetsPrerequisite, rewardLevels, resumableLevel, validRacks, type CampaignSave } from './Campaign';
import { lastLevelNumber, levelAt, readLevelNumber, writeLevelNumber, nextLevelNumber, previousLevelNumber, type LevelId, type CarriedActorView } from '../level/level';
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
export const isSaveStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string') && new Set(v).size === v.length;
/** Bounded carryover records preserve the people, rather than respawning replacements. */
export function validCivilian(e: unknown): e is EntitySnapshot {
  if (!isSaveRecord(e) || !isSaveRecord(e.transform) || !isSaveRecord(e.health) || !isSaveRecord(e.civilian) || !isSaveRecord(e.appearance)) return false;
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
const retiredWeaponMigrations: Readonly<Record<string, { to: string; minimumUnlockedLevel?: number }>> = {
  'weapon.smg': { to: 'weapon.handgun' },
  'weapon.hunting-rifle': { to: 'weapon.handgun', minimumUnlockedLevel: 10 },
};
function migrateRetiredWeapons(raw: unknown): unknown {
  if (!isSaveRecord(raw) || !Array.isArray(raw.ownedActions)) return raw;
  const retired = (id: unknown): string | undefined => {
    const legacy = Object.hasOwn(retiredWeaponMigrations, String(id)) ? retiredWeaponMigrations[String(id)] : undefined;
    return legacy && !(legacy.minimumUnlockedLevel !== undefined && Number(raw.unlockedLevel) >= legacy.minimumUnlockedLevel) ? legacy.to : undefined;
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
  const actor = (e: unknown): e is EntitySnapshot => {
    if (!isSaveRecord(e) || !isSaveRecord(e.transform) || !isSaveRecord(e.health)) return false;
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
        (Number(health.current) === 0 &&
          levelPackages().reduce((allowed, p) => {
            if (allowed) return true;
            const view: CarriedActorView = {
              archetype: typeof e.archetype === 'string' ? e.archetype : '',
              health: { current: Number(health.current), max: Number(health.max) },
              ...(isSaveRecord(e.vehicle) ? { vehicle: e.vehicle } : {}),
            };
            return p.campaign.admitsZeroHealthTransportActor?.(view) ?? false;
          }, false))) &&
      Number(health.current) <= Number(health.max)
    );
  };
  const vehicle = raw.vehicle;
  if (
    !actor(vehicle) ||
    !vehicleTraits(String(vehicle.archetype))?.armoured ||
    !isSaveRecord(vehicle.vehicle) ||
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
      : (resumableLevel(raw as unknown as CampaignSave) ?? levelAt(readLevelNumber(Number((raw as Record<string, unknown>).unlockedLevel))!));
    if (!level) throw new Error('Resume record has no owning level');
    resume = { ...(resume as Record<string, unknown>), level };
    raw = { ...raw, levelResume: resumeCodec(level).migrate(resume) };
  }
  if (isSaveRecord(raw)) {
    raw = {
      ...raw,
      completedLevels: readLevelNumber(raw.completedLevels) ?? raw.completedLevels,
      unlockedLevel: readLevelNumber(raw.unlockedLevel) ?? raw.unlockedLevel,
      ...(isSaveRecord(raw.pending) && Number.isInteger(raw.pending.level)
        ? { pending: { ...raw.pending, level: readLevelNumber(raw.pending.level) ?? raw.pending.level } }
        : {}),
    };
  }
  return raw;
}
export function validateSave(raw: unknown): raw is CampaignSave {
  if (
    !isSaveRecord(raw) ||
    raw.version !== 3 ||
    !Number.isSafeInteger(raw.seed) ||
    !['female', 'male'].includes(String(raw.character)) ||
    !Number.isInteger(raw.unlockedLevel) ||
    Number(raw.unlockedLevel) < 1 ||
    Number(raw.unlockedLevel) > lastLevelNumber ||
    !Number.isInteger(raw.completedLevels) ||
    Number(raw.completedLevels) < 0 ||
    Number(raw.completedLevels) > lastLevelNumber
  )
    return false;
  if (raw.difficulty !== undefined && !['simple', 'hard'].includes(String(raw.difficulty))) return false;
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
    save.upgrades.length !== rewardLevels().filter(n => n <= save.completedLevels).length * 2
  )
    return false;
  const expectedLevel = save.pending?.phase === 'unlock' || save.pending?.phase === 'cards'
    ? nextLevelNumber(nextLevelNumber(save.completedLevels))
    : nextLevelNumber(save.completedLevels);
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
      !Number.isSafeInteger(cleared.level) ||
      !levelAt(cleared.level) ||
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
          !missionStatKeys.map(key => result[key]).every(
            value => typeof value === 'number' && Number.isFinite(value) && value >= 0,
          ) ||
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
  if (rewarded.every(level => level < save.completedLevels) && save.pending) return false;
  if (save.pending) {
    const p = save.pending;
    if (
      !isSaveRecord(p) ||
      !Number.isInteger(p.level) ||
      !rewarded.includes(p.level) ||
      !['unlock', 'cards', 'racks'].includes(p.phase) ||
      !isSaveStringArray(p.cards) ||
      p.cards.some(id => !Object.hasOwn(upgrades, id)) ||
      previousLevelNumber(save.unlockedLevel) !== p.level
    )
      return false;
    if (p.phase === 'racks') {
      if (save.completedLevels !== p.level || p.cards.length !== 3 || p.cards.filter(id => save.upgrades.includes(id)).length !== 2)
        return false;
    } else if (
      save.completedLevels !== previousLevelNumber(p.level) ||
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
  return `${checkpointPrefix}[${JSON.stringify(storedCampaign(campaign as CampaignSave))},${JSON.stringify(view)},${snapshot}]`;
}
function storedCampaign<T extends { completedLevels: CampaignSave['completedLevels']; unlockedLevel: CampaignSave['unlockedLevel']; pending?: CampaignSave['pending'] }>(save: T): T {
  return {
    ...save,
    completedLevels: writeLevelNumber(save.completedLevels),
    unlockedLevel: writeLevelNumber(save.unlockedLevel),
    ...(save.pending ? { pending: { ...save.pending, level: writeLevelNumber(save.pending.level) } } : {}),
  };
}
/** Keep small/legacy saves readable; full finale snapshots need lossless storage compression.
 * Binary strings are valid localStorage values and avoid base64's extra size. */
export function encodeSave(save: CampaignSave): string {
  const text = JSON.stringify(storedCampaign(save));
  return text.length < 65536 ? text : compressedPrefix + strFromU8(gzipSync(strToU8(text), { level: 1, mtime: 0 }), true);
}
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
