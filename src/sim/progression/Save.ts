import { corgiArchetype } from '../../data/npcs';
import { vehicleTraits } from '../../data/vehicles';
import { gzipSync, gunzipSync, strFromU8, strToU8 } from 'three/addons/libs/fflate.module.js';
import { isLevelId, levelPackage, levelPackages } from '../level/levelRegistry';
import { rocketZoomLimit } from '../../data/cameraFraming';
import { catalog, mountedActions } from '../../data/actions/catalog';
import { upgrades } from '../../data/upgrades';
import { eligible, lostWeapons, meetsPrerequisite, rewardLevels, resumableLevel, validRacks, type CampaignSave } from './Campaign';
import { lastLevelNumber, levelAt } from '../level/level';
import type { EntitySnapshot } from '../world/types';
import { currentTimeOfDay } from '../../data/timeOfDay';
export const SAVE_KEY = 'minor-incident.campaign';
/** The saved level owns the codec for its mid-level checkpoint. */
function resumeCodec(id: string): NonNullable<import('../level/level').LevelCampaign['resume']> {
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
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string') && new Set(v).size === v.length;
/** Bounded carryover records preserve the people, rather than respawning replacements. */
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
/** The courier's own moves (bare hands, kick): every campaign owns them. */
const courierMoves = Object.values(catalog)
  .filter(def => def.bareHands || def.kick)
  .map(def => def.id);
/** Retired actions in old saves and the action that replaces them. */
const renamedActions: Readonly<Record<string, string>> = { 'weapon.flashbang': 'weapon.molotov' };
const renamed = (id: unknown): string | undefined => (typeof id === 'string' ? renamedActions[id] : undefined);
/** No level grants an SMG or hunting rifle (the handgun is the only firearm) before the level named here (the hunting rifle is a
 * legitimate farm discovery from L10). Old saves hold `to` instead; the pending reward drops its retired weapon choice flag. */
const legacyL3: Readonly<Record<string, { to: string; keptFromLevel?: number }>> = {
  'weapon.smg': { to: 'weapon.handgun' },
  'weapon.hunting-rifle': { to: 'weapon.handgun', keptFromLevel: 10 },
};
function dropLegacyL3Weapons(raw: unknown): unknown {
  if (!record(raw) || !Array.isArray(raw.ownedActions)) return raw;
  const retired = (id: unknown): string | undefined => {
    const legacy = Object.hasOwn(legacyL3, String(id)) ? legacyL3[String(id)] : undefined;
    return legacy && !(legacy.keptFromLevel !== undefined && Number(raw.unlockedLevel) >= legacy.keptFromLevel) ? legacy.to : undefined;
  };
  const swap = (ids: unknown): unknown => (Array.isArray(ids) ? [...new Set(ids.map(id => renamed(id) ?? retired(id) ?? id))] : ids);
  const owned = swap(raw.ownedActions) as string[],
    out: Record<string, unknown> = { ...raw, ownedActions: owned };
  const selected = renamed(raw.selectedAction) ?? (typeof raw.selectedAction === 'string' ? retired(raw.selectedAction) : undefined);
  if (selected) out.selectedAction = selected;
  if (record(raw.racks)) out.racks = { ...raw.racks, LEFT: swap(raw.racks.LEFT), RIGHT: swap(raw.racks.RIGHT) };
  if (record(raw.pending)) {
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
        (!!vehicleTraits(String(e.archetype))?.armoured &&
          record(e.vehicle) &&
          e.vehicle.floor === true &&
          Number(health.current) === 0)) &&
      Number(health.current) <= Number(health.max)
    );
  };
  const vehicle = raw.vehicle;
  if (
    !actor(vehicle) ||
    !vehicleTraits(String(vehicle.archetype))?.armoured ||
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
/** Companion identity is carried independently of the sheltered human roster. */
export function validCorgi(raw: unknown): boolean {
  if (!record(raw) || !record(raw.companion) || !record(raw.health) || !record(raw.transform)) return false;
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
  l4FlankTarget: 'flankTarget',
  l4ArmyApproach: 'armyApproach',
  l8ShotRefreshAt: 'shotRefreshAt',
  cureRegion: 'encounterRegion',
};
/** Civilian state keys renamed since saves were written: the panic layer was `l1`, an enclosure animal `zooAnimal`. */
const renamedCivilianKeys: Readonly<Record<string, string>> = { l1: 'panic', zooAnimal: 'enclosureAnimal' };
/* eslint-enable level/no-level-identity */
/** Older gate breach approaches carried a level prefix (`l8-north-gate`). */
const legacyApproach = /^l8-(gate|south-gate|west-gate|north-gate|north-side|north-attack)$/;
/** `state` with its old keys under their current names (`renames`); the same object when nothing is renamed. */
function renameKeys(state: Record<string, unknown>, renames: Readonly<Record<string, string>>): Record<string, unknown> {
  const renamed = (key: string) => Object.hasOwn(renames, key) && !Object.hasOwn(state, renames[key]);
  if (!Object.keys(state).some(renamed)) return state;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) out[renamed(key) ? renames[key] : key] = value;
  return out;
}
function migrateInfectedState(infected: Record<string, unknown>): Record<string, unknown> {
  const approach = typeof infected.breachApproach === 'string' ? legacyApproach.exec(infected.breachApproach) : null;
  const out = renameKeys(infected, renamedInfectedKeys);
  if (!approach) return out;
  return { ...out, breachApproach: approach[1] };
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
  if (!record(raw)) return raw;
  let out: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(raw)) {
    const next = migrateSavedBodies(value);
    if (next !== value) (out ??= { ...raw })[key] = next;
  }
  const infected = (out ?? raw).infected;
  if (record(infected)) {
    const next = migrateInfectedState(infected);
    if (next !== infected) (out ??= { ...raw }).infected = next;
  }
  const civilian = (out ?? raw).civilian;
  if (record(civilian)) {
    const next = renameKeys(civilian, renamedCivilianKeys);
    if (next !== civilian) (out ??= { ...raw }).civilian = next;
  }
  return out ?? raw;
}
/** v3 (wave 3 F7): checkpoint seams are their owners' plain state, rebased by the checkpoint's tick. A v2 resume record
 * drops the L10 encounter `pressureTick` (always the checkpoint tick), unwraps a boarding record `{ state, tick }` and
 * turns the L8 open-door tuples `[id, door]` into `{ id, door }`. Returns a migrated copy (the raw save is not mutated). */
export function migrateResumeSeams(resume: unknown): unknown {
  if (!record(resume)) return resume;
  const out: Record<string, unknown> = { ...resume };
  for (const key of ['current', 'checkpoint']) {
    const checkpoint = out[key];
    if (!record(checkpoint) || !record(checkpoint.seams)) continue;
    const seams: Record<string, unknown> = {};
    for (const [name, seam] of Object.entries(checkpoint.seams)) {
      if (!record(seam)) {
        seams[name] = seam;
        continue;
      }
      const next: Record<string, unknown> = { ...seam };
      delete next.pressureTick;
      if (record(next.boarding) && record(next.boarding.state) && 'tick' in next.boarding) next.boarding = next.boarding.state;
      if (Array.isArray(next.doors))
        next.doors = next.doors.map(door => (Array.isArray(door) && door.length === 2 ? { id: door[0], door: door[1] } : door));
      seams[name] = next;
    }
    out[key] = { ...checkpoint, seams };
  }
  return out;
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
    if (!record(checkpoint) || !Array.isArray(checkpoint.entities)) continue;
    let changed = false;
    const entities = checkpoint.entities.map(entity => {
      if (!record(entity) || !record(entity.civilian) || !Array.isArray(entity.civilian.schedule)) return entity;
      const schedule = entity.civilian.schedule.map(item => {
        if (!record(item) || typeof item.anchor !== 'string' || !renamed[item.anchor]) return item;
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
    if (!record(checkpoint) || !record(checkpoint.state)) continue;
    const timeOfDay = currentTimeOfDay(checkpoint.state.timeOfDay);
    if (timeOfDay !== checkpoint.state.timeOfDay)
      (out ??= { ...resume })[key] = { ...checkpoint, state: { ...checkpoint.state, timeOfDay } };
  }
  return out ?? resume;
}
/** v0 renamed level; v2 persists completion before navigation; v3 plain checkpoint seams (`migrateResumeSeams`). Existing v1 aftermath is retained; absent records keep level defaults. */
export function migrate(raw: unknown): unknown {
  raw = migrateSavedBodies(raw);
  // Older saves may carry a now-retired desktop control choice. Keep them loadable, but
  // discard the field so every subsequent save has only the supported control scheme.
  if (record(raw) && record(raw.settings) && Object.hasOwn(raw.settings, 'controlMode')) {
    const settings = { ...raw.settings };
    delete settings.controlMode;
    raw = { ...raw, settings };
  }
  // Older saves used the finale-specific field name; keep their resume record.
  if (record(raw) && Object.hasOwn(raw, 'cureResume')) {
    const { cureResume, ...rest } = raw;
    raw = { ...rest, levelResume: rest.levelResume ?? cureResume };
  }
  if (record(raw) && raw.version === 0) {
    const { level, ...rest } = raw;
    raw = { ...rest, version: 1, unlockedLevel: level };
  }
  if (record(raw) && raw.version === 1) raw = { ...raw, version: 2 };
  if (record(raw) && raw.version === 2)
    raw = { ...raw, version: 3, ...(raw.levelResume === undefined ? {} : { levelResume: migrateResumeSeams(raw.levelResume) }) };
  if (record(raw) && raw.version === 3)
    raw = { ...raw, version: 3, unlockedLevel: raw.completedLevels === 6 && raw.unlockedLevel === 6 ? 7 : raw.unlockedLevel };
  raw = dropLegacyL3Weapons(raw);
  if (record(raw) && raw.levelResume !== undefined) {
    let resume = raw.levelResume;
    if (record(resume)) {
      resume = { ...migrateRoutineAnchors(migrateResumeLighting(resume)) };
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
                    const present = new Set(state.rack.flatMap(slot => (record(slot) ? [slot.id] : [])));
                    state.rack = state.rack.flatMap(slot => {
                      const to = record(slot) ? renamed(slot.id) : undefined;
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
              racks: record(arsenal.racks)
                ? { ...arsenal.racks, LEFT: swapFlashbang(arsenal.racks.LEFT), RIGHT: swapFlashbang(arsenal.racks.RIGHT) }
                : arsenal.racks,
            },
          };
        }
      }
    }
    const level = isLevelId((resume as Record<string, unknown>).level as string)
      ? ((resume as Record<string, unknown>).level as string)
      : (resumableLevel(raw as unknown as CampaignSave) ?? levelAt(Number((raw as Record<string, unknown>).unlockedLevel)));
    if (!level) throw new Error('Resume record has no owning level');
    resume = { ...(resume as Record<string, unknown>), level };
    raw = { ...raw, levelResume: resumeCodec(level).migrate(resume) };
  }
  for (const level of levelPackages()) {
    const own = level.campaign.saveRecord;
    if (own?.migrate && record(raw)) raw = own.migrate(raw);
  }
  return raw;
}
export function validateSave(raw: unknown): raw is CampaignSave {
  if (
    !record(raw) ||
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
    !strings(raw.ownedActions) ||
    (lostWeapons(raw as unknown as CampaignSave) === undefined && courierMoves.some(id => !(raw.ownedActions as string[]).includes(id))) ||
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
  if (
    !validRacks(save, save.racks, save.unlockedLevel, true) ||
    save.upgrades.length !== rewardLevels().filter(n => n <= save.completedLevels).length * 2
  )
    return false;
  const expectedLevel = save.completedLevels + (save.pending?.phase === 'unlock' || save.pending?.phase === 'cards' ? 2 : 1);
  if (save.unlockedLevel !== Math.min(lastLevelNumber, expectedLevel)) return false;
  if (!validSettings(save) || !validProgressRecords(save)) return false;
  if (!levelPackages().every(p => (p.campaign.saveRecord?.valid(save) ?? true) && (p.campaign.validSave?.(save) ?? true))) return false;
  if (save.transport !== undefined && !validTransport(save.transport)) return false;
  if (save.world !== undefined && (!record(save.world) || worldExtras(save.world).length > 0)) return false;
  return validPeople(save) && validResultsAndUpgrades(save) && validPending(save);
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
      !record(cleared) ||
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
      !record(resume) ||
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
/** Shelter entry, station occupants, survivor keys and rescued survivors (unique ids). */
function validPeople(save: CampaignSave): boolean {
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
  return true;
}
/** Level results and the upgrade history (prerequisites, weapons and grants owned at pick time). */
function validResultsAndUpgrades(save: CampaignSave): boolean {
  if (
    save.results !== undefined &&
    (!record(save.results) ||
      Object.entries(save.results).some(
        ([id, result]) =>
          !isLevelId(id) ||
          !record(result) ||
          !['time', 'kills', 'knockdowns', 'damage', 'deaths', 'rescued'].every(
            k => typeof result[k] === 'number' && Number.isFinite(result[k]) && Number(result[k]) >= 0,
          ) ||
          !strings(result.optionalObjectives) ||
          (result.survivors !== undefined && !strings(result.survivors)),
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
  if (save.completedLevels > Math.max(...rewarded) && save.pending) return false;
  if (save.pending) {
    const p = save.pending;
    if (
      !record(p) ||
      !Number.isInteger(p.level) ||
      !rewarded.includes(p.level) ||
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
  if (!save.levelResume) return;
  const { levelResume, ...campaign } = save;
  const { current, checkpoint, ...view } = levelResume;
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
  if (!record(raw) || !keys.some(k => raw[k] !== undefined)) return null;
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
