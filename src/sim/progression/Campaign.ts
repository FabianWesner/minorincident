import { Rng } from '../../core/Rng';
import { catalog } from '../../data/actions/catalog';
import { upgrades, type Modifiers, type UpgradeDef } from '../../data/upgrades';
import type { GearTier, SurvivorVariant } from '../../data/survivor';
import { declaredSupplier, isLevelId, levelPackage, levelPackages } from '../level/levelRegistry';
import { levelAt, levelNumber, readLevelNumber, writeLevelNumber, levelIds, firstLevel, lastLevel, noCompletedLevels, nextLevelNumber, previousLevelNumber, type LevelNumber, type LevelId } from '../level/level';
import { levelSeams } from '../level/seams';
import { isHealthySurvivor } from '../npc/types';
import type { EntitySnapshot } from '../world/types';
/** s178 PO 2026-11-19 difficulty: 'simple' is the status quo; 'hard' turns auto-healing and friendly fire on.
 * Absent (old saves/replays) means 'simple'. */
export type Difficulty = 'simple' | 'hard';
export type ProgressionPreset = `${LevelId}-default`;
export interface CampaignSettings {
  cameraShake?: boolean;
  flashReduction?: boolean;
  gore?: 'Off' | 'Reduced' | 'Full';
  quality?: 'high' | 'low' | 'auto';
  muted?: boolean;
  captions?: boolean;
  noiseRings?: boolean;
  mono?: boolean;
  haptics?: boolean;
  tinnitus?: boolean;
  bloom?: boolean;
  cheapDof?: boolean;
  vfx?: boolean;
  aimAssist?: 'Off' | 'Low' | 'Default' | 'High';
  textSize?: 1 | 1.25 | 1.5;
  colorblind?: boolean;
  slowMotion?: boolean;
}
/** Level-owned save records (a level package augments this interface with its own optional keys, e.g. a mid-level resume). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CampaignLevelRecords {}
/** Level-owned campaign world-state continuity records (`CampaignSave.world`; the package adds the town's aftermath). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CampaignWorldRecords {}
export interface CampaignSave extends CampaignLevelRecords {
  version: 3;
  seed: number;
  character: SurvivorVariant;
  /** Campaign progress as level numbers (`levelAt` / `levelNumber`): the furthest unlocked level and how many are done. */
  unlockedLevel: LevelNumber;
  completedLevels: LevelNumber;
  /** s178 difficulty of this campaign; absent (older saves) = 'simple'. */
  difficulty?: Difficulty;
  ownedActions: string[];
  upgrades: string[];
  racks: { LEFT: string[]; RIGHT: string[] };
  settings: CampaignSettings;
  /** Last selected campaign action, restored when a new level loadout is materialized. */
  selectedAction?: string;
  /** Survivor group recorded on forward completion and preserved when an earlier level is replayed. */
  arrivingGroup?: {
    /** Provenance retained for save diagnostics; on replays `from` may be later than `completedLevels`. */
    from: LevelId;
    survivors: EntitySnapshot[];
  };
  usage: Record<string, number>;
  /** The mid-level resume record of the level with a `campaign.resume` codec: latest live state and last reached retry
   *  snapshot (existing mission/chunk seams). The key keeps its first level's name: players' saves and the committed save
   *  fixtures carry it. */
  levelResume?: {
    level: import('../level/level').LevelId;
    current: import('../missions/types').MissionCheckpoint;
    checkpoint: import('../missions/types').MissionCheckpoint;
    cameraZoom?: number;
  };
  /** E31: the same unarmed APC and its complete living roster, retained across handover/save. */
  transport?: import('../vehicles/types').VehicleTransfer;
  results?: Record<string, import('../missions/types').MissionResult>;
  pending?: { level: LevelNumber; cards: string[]; phase: 'unlock' | 'cards' | 'racks' };
  /** Campaign world-state continuity: what this run's left behind in the town (src/sim/district/continuity.ts). */
  world?: CampaignWorldRecords & { infectionCleared?: { level: LevelNumber; releasedAt: number; epilogueSeen?: boolean } };
}
/** Entity IDs a level must keep free while it spawns its own cast: a level that restores the transport (APC + occupants) only after
 * the crossing's props and lamps exist, so a dressed district would otherwise hand out the incoming IDs first. */
export function reservedCampaignIds(level: LevelId, campaign?: CampaignSave): number[] | undefined {
  return levelPackage(level)?.campaign.reservedIds?.(campaign);
}
/** The latest level whose mid-level resume point the save holds (its package's `campaign.resumable`), or null. */
export function resumableLevel(save: CampaignSave): LevelId | null {
  let latest: LevelId | null = null;
  for (const pkg of levelPackages()) if (pkg.campaign.resumable?.(save)) latest = pkg.id;
  return latest;
}
/** PO 2026-10-12: the only firearm is the armory handgun; no weapon choice after any level (the machine gun is the army's pickup). */
export function newCampaign(character: SurvivorVariant = 'female', seed = 1): CampaignSave {
  if (!Number.isSafeInteger(seed) || !['female', 'male'].includes(character)) throw new RangeError('Invalid campaign');
  return {
    version: 3,
    seed,
    character,
    unlockedLevel: levelNumber(firstLevel()),
    completedLevels: noCompletedLevels,
    ownedActions: ['weapon.fists', 'weapon.kick'],
    upgrades: [],
    racks: { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] },
    settings: {},
    usage: {},
  };
}
/** The level where a new campaign starts. */
export function campaignStartLevel(): LevelId {
  return levelAt(newCampaign().unlockedLevel)!;
}
/** Set the campaign boundary at the start of its own level. */
export function enterLevel(save: CampaignSave, ownId: LevelId): void {
  save.completedLevels = previousLevelNumber(levelNumber(ownId));
  save.unlockedLevel = levelNumber(ownId);
}
/** Commit completion through the owning level and unlock its successor. */
export function completeThrough(save: CampaignSave, ownId: LevelId): void {
  const completed = levelNumber(ownId);
  save.completedLevels = save.completedLevels > completed ? save.completedLevels : completed;
  save.unlockedLevel = nextLevelNumber(completed);
}
export function completedThrough(save: CampaignSave, boundary: LevelId): boolean {
  return save.completedLevels >= levelNumber(boundary);
}
export function unlockedAt(save: CampaignSave, boundary: LevelId): boolean {
  return save.unlockedLevel === levelNumber(boundary);
}
export function completedBefore(save: CampaignSave, ownId: LevelId): boolean {
  return save.completedLevels >= previousLevelNumber(levelNumber(ownId));
}
export function unlockedAfter(save: CampaignSave, ownId: LevelId): boolean {
  return save.unlockedLevel === nextLevelNumber(levelNumber(ownId));
}
/** True only for the exact next campaign position; unlike the clamped successor this is false at the finale. */
export function isForwardCompletion(save: Pick<CampaignSave, 'completedLevels'>, ownId: LevelId): boolean {
  return save.completedLevels === previousLevelNumber(levelNumber(ownId));
}
function recordPosition(value: unknown, key: 'completedLevels' | 'unlockedLevel'): LevelNumber | undefined {
  return value && typeof value === 'object' ? readLevelNumber((value as Record<string, unknown>)[key]) : undefined;
}
export function recordCompletedAt(value: unknown, level: LevelId): boolean {
  return recordPosition(value, 'completedLevels') === levelNumber(level);
}
export function recordUnlockedAt(value: unknown, level: LevelId): boolean {
  return recordPosition(value, 'unlockedLevel') === levelNumber(level);
}
export function recordAtLevel(value: unknown, level: LevelId): boolean {
  return recordCompletedAt(value, level) && recordUnlockedAt(value, level);
}
export function recordAtPreviousBoundary(value: unknown, ownId: LevelId): boolean {
  const previous = previousLevelNumber(levelNumber(ownId));
  return recordPosition(value, 'completedLevels') === previous && recordPosition(value, 'unlockedLevel') === previous;
}
export function enterLevelRecord(value: Record<string, unknown>, ownId: LevelId): void {
  const boundary = levelNumber(ownId);
  value.completedLevels = writeLevelNumber(previousLevelNumber(boundary));
  value.unlockedLevel = writeLevelNumber(boundary);
}
export function unlockAfterRecord(value: Record<string, unknown>, ownId: LevelId): void {
  value.unlockedLevel = writeLevelNumber(nextLevelNumber(levelNumber(ownId)));
}
/** A fresh QA or debug start at the requested level, using the level package's own campaign policy. */
export function startCampaign(level: LevelId, seed = 1): CampaignSave {
  return levelPackage(level)?.campaign.preset?.() ?? newCampaign('female', seed);
}
/** Explicit level selection is a story replay; clear endgame world state that suppresses authored infection beats. */
export function resetCampaignStoryForReplay(save: CampaignSave): void {
  delete save.levelResume;
  for (const level of levelPackages()) {
    const key = level.campaign.saveRecord?.key;
    if (key) delete (save as unknown as Record<string, unknown>)[key];
  }
  if (save.world?.infectionCleared) delete save.world.infectionCleared;
}
/** The save takes the arsenal the live world's campaign holds now (owned actions and racks), e.g. before a mid-level save. */
export function adoptLiveArsenal(save: CampaignSave, live: CampaignSave): void {
  save.ownedActions = [...live.ownedActions];
  save.racks = structuredClone(live.racks);
}
/** Racks per side at level `level` (its package's `campaign.rackSize`). */
export function rackSize(level: LevelNumber): number {
  const pkg = levelPackage(levelAt(level));
  if (!pkg) throw new RangeError(`Invalid campaign level ${level}`);
  return pkg.campaign.rackSize;
}
/** A carried rack may exceed the level's size by the weapons picked up on the way (Pickups adds a slot per pickup); bounded for saves. */
export const carriedRackMax = 6;
export function validRacks(save: CampaignSave, racks: CampaignSave['racks'], level = save.unlockedLevel, carried = false): boolean {
  return [racks.LEFT, racks.RIGHT].every(
    r =>
      Array.isArray(r) &&
      r.length >= 1 &&
      r.length <= (carried ? Math.max(rackSize(level), carriedRackMax) : rackSize(level)) &&
      new Set(r).size === r.length &&
      r.every(id => save.ownedActions.includes(id)),
  );
}
export function meetsPrerequisite(save: Pick<CampaignSave, 'pending' | 'completedLevels' | 'upgrades' | 'ownedActions'>, id: string): boolean {
  if (!id.startsWith('level.')) return save.upgrades.includes(id) || save.ownedActions.includes(id);
  const required = readLevelNumber(Number(id.at(-1)));
  return required !== undefined && (save.pending?.level ?? save.completedLevels) >= required;
}
export function eligible(save: CampaignSave, d: UpgradeDef): boolean {
  return (
    !save.upgrades.includes(d.id) &&
    (!d.grant || !save.ownedActions.includes(d.grant)) &&
    d.prerequisites.every(p => meetsPrerequisite(save, p)) &&
    (!d.weapon || save.ownedActions.includes(d.weapon))
  );
}
/** Save-seeded weighted sampling without replacement, isolated from combat RNG. */
export function offer(save: CampaignSave, level: LevelNumber = nextLevelNumber(save.completedLevels)): string[] {
  const rng = new Rng(save.seed, `upgrade-offer-${writeLevelNumber(level)}`),
    pool = Object.values(upgrades).filter(d => eligible(save, d)),
    cards: string[] = [];
  while (cards.length < 3) {
    if (!pool.length) throw new Error('Insufficient valid upgrades');
    const weights = pool.map(d => 1 + d.actions.reduce((n, id) => n + Math.min(4, save.usage[id] ?? 0), 0));
    let roll = rng.next() * weights.reduce((a, b) => a + b, 0),
      index = 0;
    while (index < weights.length - 1 && (roll -= weights[index]) >= 0) index++;
    cards.push(pool.splice(index, 1)[0].id);
  }
  return cards;
}
export function modifiers(save: Pick<CampaignSave, 'upgrades'>): Modifiers {
  const m: Modifiers = {
    health: 0,
    speed: 0,
    melee: 0,
    magazine: 0,
    reload: 0,
    charges: 0,
    radius: 0,
    knockback: 0,
    ramArmor: 0,
    boost: 0,
  };
  for (const id of save.upgrades) for (const [key, value] of Object.entries(upgrades[id].modifiers)) m[key as keyof Modifiers] += value;
  return m;
}
/** Weighted stats + owned weapon tiers + abilities; neither rack order nor unused slots inflate power. */
export function powerScore(save: Pick<CampaignSave, 'upgrades' | 'ownedActions'>): number {
  const m = modifiers(save);
  return Math.round(
    100 +
      m.health +
      100 * m.speed +
      100 * m.melee +
      10 * m.magazine +
      100 * m.reload +
      20 * m.charges +
      100 * m.radius +
      100 * m.knockback +
      100 * m.ramArmor +
      100 * m.boost +
      save.ownedActions.reduce((n, id) => n + (catalog[id].category === 'ability' ? 60 : (catalog[id].tier + 1) * 20), 0) +
      save.upgrades.filter(id => upgrades[id].family === 'perk').length * 20,
  );
}
/** Weapons the levels' scripted losses took for good (`campaign.lostWeapons`); undefined when the save holds no such loss. */
export function lostWeapons(save: CampaignSave): readonly string[] | undefined {
  let lost: string[] | undefined;
  for (const level of levelPackages()) {
    const own = level.campaign.lostWeapons?.(save);
    if (own) (lost ??= []).push(...own);
  }
  return lost;
}
export function gearTier(save: CampaignSave): GearTier {
  // A scripted loss removes combat weapons, not the courier's earned clothing. Its existing
  // loss history also keeps old saves and the standalone preset on the same outfit tier.
  const lost = lostWeapons(save);
  const score = powerScore(lost ? { ...save, ownedActions: [...new Set([...save.ownedActions, ...lost])] } : save);
  return score < 240 ? 0 : score < 400 ? 1 : score < 500 ? 2 : score < 640 ? 3 : 4;
}
/** The level numbers whose first completion runs the shared reward flow: the levels without a direct hand-over. */
export function rewardLevels(): LevelNumber[] {
  return levelPackages().flatMap(p => (p.campaign.directHandover ? [] : [levelNumber(p.id)]));
}
export function beginRewards(save: CampaignSave, level: LevelId): void {
  const n = levelNumber(level),
    campaign = levelPackage(level)!.campaign;
  if (save.pending || n !== nextLevelNumber(save.completedLevels) || campaign.directHandover) throw new Error('Rewards unavailable');
  for (const id of campaign.unlocks ?? []) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
  save.unlockedLevel = save.unlockedLevel > n ? save.unlockedLevel : nextLevelNumber(n);
  save.pending = { level: n, cards: [], phase: 'unlock' };
}
export function revealCards(save: CampaignSave): void {
  if (!save.pending || save.pending.phase !== 'unlock') {
    throw new Error('Rewards unavailable');
  }
  save.pending.cards = offer(save, save.pending.level);
  save.pending.phase = 'cards';
}
export function pickUpgrades(save: CampaignSave, picks: string[]): void {
  const p = save.pending;
  if (
    !p ||
    p.phase !== 'cards' ||
    picks.length !== 2 ||
    new Set(picks).size !== 2 ||
    picks.some(id => !p.cards.includes(id) || !eligible(save, upgrades[id]))
  )
    throw new Error('Pick two offered upgrades');
  for (const id of picks) {
    save.upgrades.push(id);
    const grant = upgrades[id].grant;
    if (grant) save.ownedActions.push(grant);
  }
  save.completedLevels = p.level;
  p.phase = 'racks';
}
export function finishRewards(save: CampaignSave, racks: CampaignSave['racks']): void {
  if (save.pending?.phase !== 'racks' || !validRacks(save, racks)) throw new Error('Invalid racks');
  save.racks = structuredClone(racks);
  delete save.pending;
}
/**
 * PO decision 2026-10-07: no reward screens between levels. The data model stays (unlocks, 2 upgrades, racks); this finishes
 * whatever phase is pending with the defaults the old screens pre-selected: the first weapon alternative, the first two offered
 * upgrades, and the best melee on LEFT / best other action on RIGHT.
 */
export function completePending(save: CampaignSave): void {
  const p = save.pending;
  if (!p) return;
  if (p.phase === 'unlock') revealCards(save);
  if (save.pending!.phase === 'cards') pickUpgrades(save, save.pending!.cards.slice(0, 2));
  if (save.pending?.phase === 'racks') {
    const size = rackSize(save.unlockedLevel),
      melee = save.ownedActions.filter(id => catalog[id].category === 'melee').reverse(),
      ranged = save.ownedActions.filter(id => catalog[id].category !== 'melee').reverse();
    finishRewards(save, { LEFT: melee.slice(0, size), RIGHT: (ranged.length ? ranged : ['weapon.kick']).slice(0, size) });
  }
}
export function autoRewards(save: CampaignSave, level: LevelId): void {
  beginRewards(save, level);
  completePending(save);
}
/** The QA/menu preset of a level (its package's `campaign.preset`); optional prior history keeps the actual arriving group. */
export function preset(name: ProgressionPreset, previous?: CampaignSave | null): CampaignSave {
  const id = /^(L\d+)-default$/.exec(name)?.[1];
  const make = levelPackage(isLevelId(id) ? id : undefined)?.campaign.preset;
  if (!make) throw new Error('Unknown progression preset');
  return make(previous);
}

/** Campaign history for a standalone entry, before the preceding transition.
 * Callers name their own entry; campaign order resolves the giving package. */
export function precedingCampaignEntry(entry: LevelId, applyExit = false): CampaignSave {
  const from = levelAt(previousLevelNumber(levelNumber(entry)));
  if (!from) throw new Error('Campaign entry has no preceding level');
  const save = startCampaign(from);
  if (applyExit) levelPackage(from)?.campaign.handedOver?.(save);
  return save;
}

/** Standalone campaign entries with an explicitly declared source and destination. */
export function declaredCampaignEntry(name: keyof typeof levelSeams.campaignEntries): CampaignSave {
  const source = levelAt(readLevelNumber(levelSeams.campaignEntries[name].sourceLevel)!);
  if (!source) throw new Error(`Unknown source level in campaign entry ${name}`);
  return startCampaign(source);
}

/** Preset building block: the campaign as level `from` hands it on at its exit (its preset, then its `handedOver` hook). */
export function handedOverFrom(from: LevelId): CampaignSave {
  const save = preset(`${from}-default`);
  levelPackage(from)?.campaign.handedOver?.(save);
  return save;
}

/** Rewards before the owner's entry, folding every preceding package's declared reward policy. */
export function rewardedRunBefore(entry: LevelId, pickups: boolean | 'afterRewards' = true, armed = false): CampaignSave {
  const pickupTiming = pickups === 'afterRewards' ? pickups : pickups ? 'beforeRewards' : 'none';
  const save = newCampaign();
  let foldedPickup: string | undefined;
  for (const id of levelIds) {
    if (id === entry) break;
    const campaign = levelPackage(id)!.campaign;
    if (pickupTiming === 'beforeRewards' && campaign.optionalPickup && !save.ownedActions.some(id => catalog[id]?.requiredArsenal)) {
      save.ownedActions.push(campaign.optionalPickup);
      foldedPickup = campaign.optionalPickup;
    }
    if (!campaign.directHandover) autoRewards(save, id);
    else {
      save.completedLevels = levelNumber(id);
      save.unlockedLevel = nextLevelNumber(save.completedLevels);
    }
  }
  if (pickupTiming === 'afterRewards') {
    for (const pkg of levelPackages()) {
      if (pkg.id === entry) break;
      const pickup = pkg.campaign.optionalPickup;
      if (pickup && !save.ownedActions.some(id => catalog[id]?.requiredArsenal)) {
        save.ownedActions.push(pickup);
        foldedPickup = pickup;
      }
    }
  }
  if (armed) {
    if (!foldedPickup) throw new Error(`Armed campaign entry ${entry} has no folded optional pickup`);
    save.racks = {
      LEFT: [foldedPickup, 'weapon.bat'],
      RIGHT: ['weapon.army-mg', 'weapon.handgun', 'weapon.kick'],
    };
  }
  return save;
}

/** Standalone armed entry: rewards on the preceding route, then the authored mid-campaign racks. */
export function armedRunBefore(entry: LevelId): CampaignSave {
  return rewardedRunBefore(entry, 'afterRewards', true);
}

/** Preset building block: keep the previous level's escaped group from `previous` when it has one. */
export function keepArrivingGroup(
  save: CampaignSave,
  previous: CampaignSave | null | undefined,
): void {
  if (!previous) return;
  if (previous.arrivingGroup !== undefined) save.arrivingGroup = structuredClone(previous.arrivingGroup);
}

/** The group recorded by the latest forward completion. */
export function arrivingSurvivors(save: CampaignSave | null | undefined): readonly EntitySnapshot[] | undefined {
  if (!save) return undefined;
  return save.arrivingGroup?.survivors;
}

/** A debug level-list start gets a structurally valid fixture at that level's normal campaign boundary. */
export function debugCampaign(level: LevelId, current: CampaignSave | null): CampaignSave {
  const make = levelPackage(level)?.campaign.preset;
  const save = make ? make(current) : newCampaign(current?.character ?? 'female', current?.seed ?? 1);
  // Level-list starts use the level's normal boundary arsenal, but still honor the
  // weapon the player was carrying when it exists in that arsenal.
  if (current?.selectedAction && [...save.racks.LEFT, ...save.racks.RIGHT].includes(current.selectedAction))
    save.selectedAction = current.selectedAction;
  if (current) {
    save.character = current.character;
    save.seed = current.seed;
    save.settings = structuredClone(current.settings);
    if (current.difficulty) save.difficulty = current.difficulty;
  }
  return save;
}

/** The finale roster prefers a declared contribution, then the forward-completion arriving group. */
export function finaleRoster(save: CampaignSave, reader: LevelId): readonly EntitySnapshot[] | undefined {
  const crossing = declaredSupplier('finaleContribution', reader)?.(save);
  return crossing ?? save.arrivingGroup?.survivors;
}

/** Campaign credits name the living, uninfected survivors of the finale roster. */
export function creditsSurvivors(save: CampaignSave): string[] | undefined {
  const roster = finaleRoster(save, lastLevel());
  if (roster === undefined) return undefined;
  return roster.filter(isHealthySurvivor).flatMap(e => (e.civilian?.survivor?.key ? [e.civilian.survivor.key] : []));
}
