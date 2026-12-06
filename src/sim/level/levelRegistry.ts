/**
 * The level registry: the one place shared code looks up a level package by id. The composition roots install it by
 * importing src/levels/install (main.ts, the Vitest setup, tools/sim-runner). Looking up a level id before that is a
 * loud error, never a silent fall-back to default behaviour.
 */
import { levelIds, type LevelId, type CampaignOrder, type LevelPackage } from './level';
import { dialogue } from '../../data/dialogue';
import type { AnyTickFields } from '../../core/ticks';
export let entityTickContributions: readonly AnyTickFields[] = [];
import { registerBarricadeTraits } from '../../data/barricades';

let packages: Readonly<Record<LevelId, LevelPackage>> | null = null;

export function registerLevels(all: Readonly<{ [Id in LevelId]: LevelPackage<Id> }>): void {
  packages = all;
  entityTickContributions = levelIds.map(id => all[id].entityTicks ?? {});
  for (const id of levelIds) Object.assign(dialogue, all[id].dialogue);
  registerBarricadeTraits(levelIds.map(id => all[id].barricadeTraits ?? {}));
}

export function isLevelId(id: unknown): id is LevelId {
  return typeof id === 'string' && (levelIds as readonly string[]).includes(id);
}

/** Every registered level package (in level order). */
export function levelPackages(): CampaignOrder<LevelPackage> {
  if (!packages) throw new Error('level registry not installed: import src/levels/install first');
  return levelIds.map(id => packages![id]) as unknown as CampaignOrder<LevelPackage>;
}

/** The package of a level id; undefined for any other scenario or mission id (fixtures, sandboxes). */
export function levelPackage<const Id extends LevelId>(id: Id | null | undefined): LevelPackage<Id> | undefined {
  if (!isLevelId(id)) return undefined;
  if (!packages) throw new Error(`level registry not installed (looking up ${id}): import src/levels/install first`);
  return packages[id] as LevelPackage<Id>;
}
