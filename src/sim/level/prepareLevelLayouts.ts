/** Apply a level's layout geometry preparation before simulation or QA tools construct district worlds. */
import type { DistrictLayout } from '../../content/districts/types';
import { levelNumber, type LevelCarryIn, type LevelId } from './level';
import { levelPackage, levelPackages } from './levelRegistry';
import { levelSeams } from './seams';

export function prepareLevelLayouts(
  level: LevelId,
  layouts: DistrictLayout[],
  aftermath: LevelCarryIn['aftermath'] = null,
): DistrictLayout[] {
  const prepare = levelPackage(level)?.hooks?.layout?.geometry?.prepare;
  if (!prepare) return layouts;
  const readers: readonly number[] = levelSeams.packageMembers.aftermathLayout.readingLevels;
  if (readers.includes(levelNumber(level))) {
    const suppliers = levelPackages().flatMap(candidate => candidate.aftermathLayout ? [candidate.aftermathLayout] : []);
    if (suppliers.length === 0) throw new Error('No aftermath layout registered');
    if (suppliers.length !== 1) throw new Error('Multiple aftermath layouts registered');
    return prepare(layouts, { carry: aftermath, aftermathLayout: suppliers[0] });
  }
  return prepare(layouts, { carry: aftermath });
}

/** Prepare a level's layouts with the carry-in from its standard campaign preset. */
export function preparePresetLayouts(level: LevelId, layouts: DistrictLayout[]): DistrictLayout[] {
  const policy = levelPackage(level)?.campaign;
  const aftermath = policy?.carryIn?.(policy.preset?.()).aftermath ?? null;
  return prepareLevelLayouts(level, layouts, aftermath);
}
