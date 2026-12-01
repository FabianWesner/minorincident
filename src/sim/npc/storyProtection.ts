import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { missionHooks } from '../missions/levelRules';

/**
 * Required story actors stay human and standing until their beat completes (the level's `storyProtected` hook reads the
 * checkpointed mission state, so retries restore protection without a separate timer). Regular allies and rescued
 * followers retain their ordinary combat/infection rules.
 */
export function storyProtected(world: SimWorld, entity: EntitySnapshot): boolean {
  if (!entity.civilian && !entity.escort) return false;
  const s = world.missions?.state;
  const playing = !!s && s.phase !== 'result' && s.phase !== 'progression';
  return !!missionHooks(world).storyProtected?.(world, entity, playing);
}

/**
 * E32-AC08 (PO 10-13): "The player's own corgi remains completely safe and is never infected." One predicate for every path that
 * could turn, target, substitute or cure-damage an actor: the companion entity (`char.corgi`). Domestic pets walking with owners
 * are other dogs and keep their ordinary outbreak rules.
 */
export function isCorgi(entity: { companion?: unknown; archetype?: string } | undefined): boolean {
  return !!entity && (!!entity.companion || entity.archetype === 'char.corgi');
}
/** Asset/variant spellings that would draw the corgi as an enemy (spawn substitution guard). */
export function isCorgiModel(model: string | undefined): boolean {
  return !!model && /corgi/i.test(model);
}
/** The cure front and every other infected-only effect: only living entities flagged infected, never the corgi. */
export function cureCanKill(entity: { companion?: unknown; archetype?: string; infected?: unknown }): boolean {
  return !!entity.infected && !isCorgi(entity);
}
