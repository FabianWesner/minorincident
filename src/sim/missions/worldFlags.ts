/**
 * Derived world flags: the story input lock (`world.storyLock`) and the infected population policy (level cap, strict,
 * downedExcluded) are functions of the loaded level's state, answered by `LevelController.worldFlags()`. Mission applies
 * them after begin and after every checkpoint restore or resume; a level applies them where its state changes them.
 * No level writes `world.storyLock` or the cap policy by hand, so a restored or resumed level cannot keep a stale lock
 * (the "Continue loses HUD" class).
 */
import type { SimWorld } from '../world/SimWorld';
import type { PopulationBudget } from '../population/PopulationBudget';

/** The population policy (src/sim/population/PopulationBudget.ts); omitted members stay as they are. */
export interface PopulationPolicy {
  readonly levelCap?: number;
  readonly strict?: boolean;
  readonly downedExcluded?: boolean;
}
export interface LevelWorldFlags {
  /** The story holds the courier's input (HUD hidden). */
  readonly storyLock?: boolean;
  readonly population?: PopulationPolicy;
}

/** Applies every flag the controller derives (Mission: after begin and after each restore or resume). */
export function deriveWorldFlags(world: SimWorld): void {
  deriveStoryLock(world);
  derivePopulationPolicy(world);
}
/**
 * Applies the controller's story lock. `fresh` starts a new lock record (the skip request resets); otherwise a lock that
 * is already held keeps its record. A controller without the flag leaves the world as is.
 */
export function deriveStoryLock(world: SimWorld, fresh = true): void {
  const lock = world.missions?.controller?.worldFlags?.().storyLock;
  if (lock === undefined) return;
  if (!lock) world.storyLock = null;
  else if (fresh || !world.storyLock) world.storyLock = { scripted: null, skip: false };
}
/** Applies the controller's population policy to the infected budget (omitted members stay as they are). */
export function derivePopulationPolicy(world: SimWorld): void {
  const policy = world.missions?.controller?.worldFlags?.().population,
    budget = world.infected?.population;
  if (policy && budget) applyPopulationPolicy(budget, policy);
}
/** Sets the policy's members on the budget (a level service that installs before its mission uses it directly). */
export function applyPopulationPolicy(budget: PopulationBudget, policy: PopulationPolicy): void {
  if (policy.levelCap !== undefined) budget.levelCap = policy.levelCap;
  if (policy.strict !== undefined) budget.strict = policy.strict;
  if (policy.downedExcluded !== undefined) budget.downedExcluded = policy.downedExcluded;
}
