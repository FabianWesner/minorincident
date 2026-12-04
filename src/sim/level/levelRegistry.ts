/**
 * The level registry: the one place shared code looks up a level package by id. The composition roots install it by
 * importing src/levels/install (main.ts, the Vitest setup, tools/sim-runner). Looking up a level id before that is a
 * loud error, never a silent fall-back to default behaviour.
 */
import { levelIds, type LevelId, type LevelPackage } from './level';
import { dialogue } from '../../data/dialogue';
import type { AnyTickFields } from '../../core/ticks';
export let entityTickContributions: readonly AnyTickFields[] = [];
import { registerBarricadeTraits } from '../../data/barricades';

let packages: Readonly<Record<LevelId, LevelPackage>> | null = null;

export function registerLevels(all: Readonly<Record<LevelId, LevelPackage>>): void {
  packages = all;
  entityTickContributions = levelIds.map(id => all[id].entityTicks ?? {});
  for (const id of levelIds) Object.assign(dialogue, all[id].dialogue);
  registerBarricadeTraits(Object.assign({}, ...levelIds.map(id => all[id].barricadeTraits)));
}

export function isLevelId(id: string | null | undefined): id is LevelId {
  return !!id && (levelIds as readonly string[]).includes(id);
}

/** Every registered level package (in level order). */
export function levelPackages(): readonly LevelPackage[] {
  if (!packages) throw new Error('level registry not installed: import src/levels/install first');
  return levelIds.map(id => packages![id]);
}

/** The package of a level id; undefined for any other scenario or mission id (fixtures, sandboxes). */
export function levelPackage(id: string | null | undefined): LevelPackage | undefined {
  if (!isLevelId(id)) return undefined;
  if (!packages) throw new Error(`level registry not installed (looking up ${id}): import src/levels/install first`);
  return packages[id];
}
