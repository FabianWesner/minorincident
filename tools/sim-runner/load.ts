/**
 * The one headless level loader. Tests, tools, the sim runner, bots and the acceptance fixtures load a campaign level
 * here: the level's layouts through the production `loadLayouts` (read from public/ on disk), the package's
 * `campaign.carryIn` / `reservedIds` / `onLoaded` hand-over, the level's default preset when no save is given, and the
 * optional QA hooks (passive policy). The mission is loaded and begun.
 */
import '../../src/levels/install';
import '../../src/debug/scenarios';
import { readFileSync } from 'node:fs';
import type { L4Profile } from '../../src/debug/bot/LevelFourBot';
import type { L6Profile } from '../../src/debug/bot/LevelSixBot';
import type { DistrictLayout } from '../../src/content/districts/types';
import { compositions } from '../../src/content/compositions';
import { loadLayouts } from '../../src/sim/district/layouts';
import { preset, reservedCampaignIds, type CampaignSave } from '../../src/sim/progression/Campaign';
import { applyCampaign } from '../../src/sim/progression/apply';
import { resolveCampaignMission } from '../../src/sim/missions/campaignMission';
import type { LevelId } from '../../src/sim/level/level';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import type { Mission } from '../../src/sim/missions/Mission';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { propVariant } from './propVariants';

/** Reads a public asset URL (`/assets/...`) from the working tree, for `loadLayouts` outside the browser. */
export const readPublicJson = async (url: string): Promise<unknown> => JSON.parse(readFileSync(`public${url}`, 'utf8'));
/** The authored layouts of a level's (or sandbox's) composition, read and validated as the game does. A private copy
 *  per call: `loadLayouts` caches the documents, and headless runs must not share mutable layouts between worlds. */
export async function compositionLayouts(level: string): Promise<DistrictLayout[]> {
  return structuredClone((await loadLayouts(level, undefined, readPublicJson)).layouts);
}

/** Optional observation/configuration for sim audits; the native input policies stay shared. */
export interface LevelRunHooks {
  /** The tier label of the run (reports, fingerprint cases); the simulation has no tier, so it changes nothing. */
  quality?: 'high' | 'low';
  l9Route?: string;
  l9Detour?: boolean;
  /** Preserve the native route/objectives while disabling player attacks and incoming damage. */
  passive?: boolean;
  /** QA observation window after native L10 charge activation; not a gameplay timer. */
  passiveHoldSeconds?: number;
  beforeBegin?: (world: SimWorld) => void;
  /** Stop a disposable QA route after an observer has captured its required sample. */
  stopWhen?: (world: SimWorld) => boolean;
  /** Native observer called after each simulation tick. */
  onTick?: (world: SimWorld) => void;
  beforeDispose?: (world: SimWorld) => void;
  /** Native L6 adversarial QA policy; gameplay runs keep the ordinary policy. */
  l6Profile?: L6Profile;
  /** Native L4 stationary QA policy; gameplay runs keep the ordinary policy. */
  l4Profile?: L4Profile;
  /** Follow the same per-turn L4 marker position shown by the HUD in focused native probes. */
  l4VisibleMarker?: boolean;
  /** Keep the skilled L10 policy while applying the player's walk modifier. */
  l10Walk?: boolean;
}
/** Internal signal used to end an intentionally partial observer route. */
export class LevelRunStopped extends Error {
  constructor() {
    super('Level run stopped by observer');
    this.name = 'LevelRunStopped';
  }
}

/** The world's passive policy: native route and objectives, no player attacks and no incoming damage. */
function makePassive(world: SimWorld, level: LevelId): void {
  const applyInput = world.applyInput.bind(world);
  world.applyInput = (frame, scheme) => {
    const m = world.systems.missions?.state;
    // Hold at the native defence position. The skilled policy otherwise
    // dodges during L4 and flees L3 before its later waves can be observed.
    const hold = (level === 'L3' && !!m?.l3?.attackAt) || (level === 'L4' && m?.l4?.phase === 'war');
    // L10 has combat-locked roadblocks before its stationary hold. Use
    // ordinary combat inputs on approach, then suppress attacks for the
    // measured hold as in the other passive windows.
    if (level === 'L10' && !m?.states['cure-installed']) {
      applyInput(frame, scheme);
      return;
    }
    applyInput(
      {
        ...frame,
        ...(hold ? { move: { x: 0, z: 0 } } : {}),
        mouseAttack: false,
        activeAttack: false,
        attackInPlace: false,
        attackTarget: undefined,
        left: { down: false, held: false, up: false },
        right: { down: false, held: false, up: false },
      },
      scheme,
    );
  };
  world.systems.player!.damage = () => 0;
}
/** Loads `level` headless with `campaign` (else the level's default preset; L1 starts without a save) and begins it. */
export async function loadLevel(
  level: LevelId,
  seed: number,
  campaign?: CampaignSave,
  props: -4 | 0 | 4 = 0,
  hooks?: LevelRunHooks,
): Promise<SimWorld> {
  const world = new SimWorld();
  try {
    await world.init();
    const composition = compositions[level],
      layouts = await compositionLayouts(level),
      pkg = levelPackage(level)!,
      carry = pkg.campaign.carryIn?.(campaign) ?? { aftermath: null };
    world.loadComposition(
      composition,
      propVariant(layouts, props),
      seed,
      carry.aftermath,
      carry.carriedSurvivors,
      carry.carriedCompanion,
      reservedCampaignIds(level, campaign),
    );
    if (hooks?.passive) makePassive(world, level);
    if (campaign) applyCampaign(world, campaign);
    else if (level !== 'L1') applyCampaign(world, preset(`${level}-default`));
    pkg.campaign.onLoaded?.(world);
    world.loadMission(resolveCampaignMission(level, world.systems.districts!));
    hooks?.beforeBegin?.(world);
    world.systems.missions!.begin();
    return world;
  } catch (error) {
    world.dispose();
    throw error;
  }
}
/** `loadLevel` for callers that drive the mission directly. */
export async function loadMission(level: LevelId, seed: number, campaign?: CampaignSave): Promise<{ world: SimWorld; mission: Mission }> {
  const world = await loadLevel(level, seed, campaign);
  return { world, mission: world.systems.missions! };
}
