/**
 * Per-level values that shared systems read. A level package supplies only the values that differ from
 * `defaultLevelRules` (the behaviour of a world without a level). Read through `worldRules` (keyed by the loaded
 * scenario, recomputed per call so fixtures that override `world.scenario` still work) or `missionRules` (keyed by
 * the loaded mission); each call site keeps the binding it had before the rules were extracted.
 */
import type { SimWorld } from '../world/SimWorld';
import { levelPackage } from './levelRegistry';

export interface LevelRules {
  /** World assembly (SimWorld.loadComposition). */
  readonly world: {
    /** Reserve the ids of survivors carried in from the previous level. */
    readonly reservesCarriedIds: boolean;
    /** Keep the L1 aftermath (props, toys) passed in by the campaign. */
    readonly keepsAftermath: boolean;
    /** The courier's ground support stays active while her locomotion is disabled. */
    readonly playerSupportWhenDisabled: boolean;
  };
}

export const defaultLevelRules: LevelRules = {
  world: { reservesCarriedIds: false, keepsAftermath: false, playerSupportWhenDisabled: false },
};

/** A level's rules: the defaults with the level's own values. */
export function levelRules(overrides: { world?: Partial<LevelRules['world']> }): LevelRules {
  return { world: { ...defaultLevelRules.world, ...overrides.world } };
}

/** Rules of the loaded scenario (`world.scenario`). */
export function worldRules(world: SimWorld): LevelRules {
  return levelPackage(world.scenario)?.rules ?? defaultLevelRules;
}

/** Rules of the loaded mission (`world.missions.def.id`). */
export function missionRules(world: SimWorld): LevelRules {
  return levelPackage(world.missions?.def.id)?.rules ?? defaultLevelRules;
}
