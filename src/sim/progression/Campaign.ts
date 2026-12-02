import { Rng } from '../../core/Rng';
import { actionTraits, catalog } from '../../data/actions/catalog';
import { upgrades, type Modifiers, type UpgradeDef } from '../../data/upgrades';
import type { GearTier, SurvivorVariant } from '../../data/survivor';
import { isSanctuaryHeavy } from '../../data/campaignArsenal';
import { levelPackage, levelPackages } from '../missions/levelRegistry';
/** Campaign through The Cure (specs/po-levels-9-10-2026-10-13.md). */
export type Level = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
/** s178 PO 2026-11-19 difficulty: 'simple' is the status quo; 'hard' turns auto-healing and friendly fire on.
 * Absent (old saves/replays) means 'simple'. */
export type Difficulty = 'simple' | 'hard';
export type ProgressionPreset = `L${2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}-default`;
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
  unlockedLevel: Level;
  completedLevels: number;
  /** s178 difficulty of this campaign; absent (older saves) = 'simple'. */
  difficulty?: Difficulty;
  ownedActions: string[];
  upgrades: string[];
  racks: { LEFT: string[]; RIGHT: string[] };
  settings: CampaignSettings;
  /** Last selected campaign action, restored when a new level loadout is materialized. */
  selectedAction?: string;
  usage: Record<string, number>;
  /** E23 handover: the survivors (keys) that reached the Metro station alive. */
  survivors?: string[];
  /** Actual safe-space doorway used, with the outward heading for the return. */
  shelterEntry?: { x: number; z: number; yaw: number };
  /** E31: the same unarmed APC and its complete living roster, retained across handover/save. */
  /** Committed crash transaction: history only; never usable equipment or followers. */
  crossingHandover?: {
    applied: true;
    checkpoint: 'cure-crash';
    anchor: import('../world/types').Transform;
    corgi?: import('../world/types').EntitySnapshot;
    researchCompanion?: import('../world/types').EntitySnapshot;
    preCrashDurability: number;
    lostWeapons: string[];
    shelteredPassengers: import('../world/types').EntitySnapshot[];
  };
  /** Latest live state and last reached retry snapshot; uses the existing mission/chunk seams. */
  cureResume?: {
    current: import('../missions/types').MissionCheckpoint;
    checkpoint: import('../missions/types').MissionCheckpoint;
    cameraZoom?: number;
  };
  transport?: import('../vehicles/Vehicles').VehicleTransfer;
  stationOccupants?: import('../world/types').EntitySnapshot[];
  rescuedSurvivors?: import('../world/types').EntitySnapshot[];
  results?: Record<string, import('../missions/types').MissionResult>;
  pending?: { level: Level; cards: string[]; phase: 'unlock' | 'cards' | 'racks' };
  /** Campaign world-state continuity: what this run's left behind in the town (src/sim/district/continuity.ts). */
  world?: CampaignWorldRecords & { infectionCleared?: { level: 10; releasedAt: number; epilogueSeen?: boolean } };
}
/** Finishing level N always continues with N+1 (replays included), never with the furthest unlocked level; null after the last level. */
export const lastLevel: Level = 10;
/** Entity IDs a level must keep free while it spawns its own cast: a level that restores the transport (APC + occupants) only after
 * the crossing's props and lamps exist, so a dressed district would otherwise hand out the incoming IDs first. */
export function reservedCampaignIds(level: string, campaign?: CampaignSave): number[] | undefined {
  return levelPackage(level)?.campaign.reservedIds?.(campaign);
}
/** The latest level whose mid-level resume point the save holds (its package's `campaign.resumable`), or null. */
export function resumableLevel(save: CampaignSave): number | null {
  const pkg = [...levelPackages()].reverse().find(p => p.campaign.resumable?.(save));
  return pkg ? Number(pkg.id.slice(1)) : null;
}
export function nextLevelAfter(finished: number): Level | null {
  return finished >= 1 && finished < lastLevel ? ((finished + 1) as Level) : null;
}
/** PO 2026-10-12: the only firearm is the armory handgun; no weapon choice after any level (the machine gun is the army's pickup). */
export function newCampaign(character: SurvivorVariant = 'female', seed = 1): CampaignSave {
  if (!Number.isSafeInteger(seed) || !['female', 'male'].includes(character)) throw new RangeError('Invalid campaign');
  return {
    version: 3,
    seed,
    character,
    unlockedLevel: 1,
    completedLevels: 0,
    ownedActions: ['weapon.fists', 'weapon.kick'],
    upgrades: [],
    racks: { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] },
    settings: {},
    usage: {},
  };
}
/** Explicit level selection is a story replay; clear endgame world state that suppresses authored infection beats. */
export function resetCampaignStoryForReplay(save: CampaignSave): void {
  delete save.cureResume;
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
export function rackSize(level: number): number {
  const pkg = levelPackage(`L${level}`);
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
export function meetsPrerequisite(save: CampaignSave, id: string): boolean {
  return id.startsWith('level.')
    ? (save.pending?.level ?? save.completedLevels) >= Number(id.at(-1))
    : save.upgrades.includes(id) || save.ownedActions.includes(id);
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
export function offer(save: CampaignSave, level = save.completedLevels + 1): string[] {
  const rng = new Rng(save.seed, `upgrade-offer-${level}`),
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
export function powerScore(save: CampaignSave): number {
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
export function gearTier(save: CampaignSave): GearTier {
  // The crash removes combat weapons, not the courier's earned clothing. Its existing
  // loss history also keeps old saves and the standalone preset on the same outfit tier.
  const lost = save.crossingHandover?.lostWeapons;
  const score = powerScore(lost ? { ...save, ownedActions: [...new Set([...save.ownedActions, ...lost])] } : save);
  return score < 240 ? 0 : score < 400 ? 1 : score < 500 ? 2 : score < 640 ? 3 : 4;
}
export function beginRewards(save: CampaignSave, level: Level): void {
  if (save.pending || level !== save.completedLevels + 1 || level > 5) throw new Error('Rewards unavailable');
  for (const id of levelPackage(`L${level}`)?.campaign.unlocks ?? []) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
  save.unlockedLevel = Math.max(save.unlockedLevel, level + 1) as Level;
  save.pending = { level, cards: [], phase: 'unlock' };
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
/** The sanctuary gate takes heavy weapons for good (the hangar issues them again): out of the racks, ownership and selection. */
export function dropSanctuaryHeavy(save: CampaignSave): void {
  const keep = (ids: string[], fallback: string) => {
    const kept = ids.filter(id => !isSanctuaryHeavy(id));
    return kept.length ? kept : [fallback];
  };
  save.ownedActions = save.ownedActions.filter(id => !isSanctuaryHeavy(id));
  save.racks = { LEFT: keep(save.racks.LEFT, 'weapon.fists'), RIGHT: keep(save.racks.RIGHT, 'weapon.kick') };
  if (save.selectedAction && isSanctuaryHeavy(save.selectedAction))
    save.selectedAction = save.racks.RIGHT.find(id => !actionTraits(id)?.kick) ?? save.racks.LEFT[0];
}
export function autoRewards(save: CampaignSave, level: Level): void {
  beginRewards(save, level);
  completePending(save);
}
/** The QA/menu preset of a level (its package's `campaign.preset`); optional prior history keeps the actual arriving group. */
export function preset(name: ProgressionPreset, previous?: CampaignSave | null): CampaignSave {
  const make = levelPackage(/^(L\d+)-default$/.exec(name)?.[1])?.campaign.preset;
  if (!make) throw new Error('Unknown progression preset');
  return make(previous);
}

/** Preset building block: a new campaign with the automatic rewards of levels 1..`through`; the default run picks up the
 *  optional fire axe just before the rewards of level `axeBefore` (null = not on the way). */
export function rewardedRun(through: number, axeBefore: number | null = null): CampaignSave {
  const save = newCampaign();
  for (let level = 1; level <= through; level++) {
    if (level === axeBefore && !save.ownedActions.includes('weapon.fire-axe')) save.ownedActions.push('weapon.fire-axe');
    autoRewards(save, level as Level);
  }
  return save;
}

/** Preset building block: `rewardedRun(through)` plus the fire axe and the authored mid-campaign racks. */
export function armedRun(through: number): CampaignSave {
  const save = rewardedRun(through);
  if (!save.ownedActions.includes('weapon.fire-axe')) save.ownedActions.push('weapon.fire-axe');
  save.racks = { LEFT: ['weapon.fire-axe', 'weapon.bat'], RIGHT: ['weapon.army-mg', 'weapon.handgun', 'weapon.kick'] };
  return save;
}

/** Preset building block: keep the previous level's escaped group from `previous` when it has one. */
export function keepArrivingGroup(save: CampaignSave, previous: CampaignSave | null | undefined, from: string): void {
  if (previous?.results?.[from]?.escapedSurvivors) save.results = { [from]: structuredClone(previous.results[from]) };
}

/** A debug level-list start gets a structurally valid fixture at that level's normal campaign boundary. */
export function debugCampaign(level: Level, current: CampaignSave | null): CampaignSave {
  const make = levelPackage(`L${level}`)?.campaign.preset;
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
