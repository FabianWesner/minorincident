/**
 * Derived world flags: the story input lock (`world.storyLock`, from the controller's story shot, story.ts) and the
 * infected population policy (level cap, strict, downedExcluded, `LevelController.worldFlags()`) are functions of the
 * loaded level's state. Mission applies
 * them after begin and after every checkpoint restore or resume; a level applies them where its state changes them.
 * No level writes `world.storyLock` or the cap policy by hand, so a restored or resumed level cannot keep a stale lock
 * (the "Continue loses HUD" class).
 *
 * Live world flags (`worldFlag`): level-neutral conditions that shared sim, render and audio code reads every tick (the threat
 * is over, the boss is mortal, the courier holds the final position ...). The level answers them from its own state in
 * `LevelController.worldFlag()` on every read (no cache, so a state change is visible within the same tick); shared code never
 * reads a level's mission-state names (lint `level/no-mission-state-literal`).
 */
import type { SimWorld } from '../root/SimWorld';
import type { PopulationBudget } from '../population/PopulationBudget';

/** The population policy (src/sim/population/PopulationBudget.ts); omitted members stay as they are. */
export interface PopulationPolicy {
  readonly levelCap?: number;
  readonly strict?: boolean;
  readonly downedExcluded?: boolean;
}
export interface LevelWorldFlags {
  readonly population?: PopulationPolicy;
}

/** Conditions a level answers from its own state (`LevelController.flag`); a level without the answer reads false. */
export type LevelFlag =
  /** The level's threat is over: infected deal no damage, attack, explode or spawn, hazards and the mounted gun go quiet, civilians
   *  are no longer grabbed, the courier's weapons are lowered and the music resolves. */
  | 'hostilesCalmed'
  /** The pursuit boss is mortal: it stops regenerating, a wall stun opens its weak window, its weak spot shows. */
  | 'bossVulnerable'
  /** The final fight is on (the boss is mortal and the threat is not over yet). */
  | 'finaleActive'
  /** The courier holds the level's final position: the boss converges on it and its arena keeps it. */
  | 'holdingPosition'
  /** The courier carries the level's objective item (shown on her body). */
  | 'objectiveCarried'
  /** A scripted boss reveal is playing. */
  | 'bossReveal'
  /** The arena trap (its switch) is set up. */
  | 'trapArmed'
  /** The arena trap has fired and cannot be used again. */
  | 'trapSpent';
/** A live world flag: a level condition, or `infectionCleared` (the campaign record that the infection is over for good). */
export type WorldFlag = LevelFlag | 'infectionCleared';

/** Reads a live world flag (see the header); false without a level answer. */
export function worldFlag(world: SimWorld, flag: WorldFlag): boolean {
  if (flag === 'infectionCleared') return !!world.systems.progression?.campaign?.world?.infectionCleared;
  return world.systems.missions?.controller?.worldFlag?.(flag) ?? false;
}

/** Applies every flag the controller derives (Mission: after begin and after each restore or resume). */
export function deriveWorldFlags(world: SimWorld): void {
  deriveStoryLock(world);
  derivePopulationPolicy(world);
}
/**
 * Applies the input lock of the controller's story shot. `fresh` starts a new lock record (the skip request resets);
 * otherwise a lock that is already held keeps its record. A controller without story shots leaves the world as is.
 */
export function deriveStoryLock(world: SimWorld, fresh = true): void {
  const controller = world.systems.missions?.controller;
  if (!controller?.story) return;
  if (!controller.story()?.lockInput) world.storyLock = null;
  else if (fresh || !world.storyLock) world.storyLock = { scripted: null, skip: false };
}
/** Applies the controller's population policy to the infected budget (omitted members stay as they are). */
export function derivePopulationPolicy(world: SimWorld): void {
  const policy = world.systems.missions?.controller?.worldFlags?.().population,
    budget = world.systems.infected?.population;
  if (policy && budget) applyPopulationPolicy(budget, policy);
}
/** Sets the policy's members on the budget (a level service that installs before its mission uses it directly). */
export function applyPopulationPolicy(budget: PopulationBudget, policy: PopulationPolicy): void {
  if (policy.levelCap !== undefined) budget.levelCap = policy.levelCap;
  if (policy.strict !== undefined) budget.strict = policy.strict;
  if (policy.downedExcluded !== undefined) budget.downedExcluded = policy.downedExcluded;
}
