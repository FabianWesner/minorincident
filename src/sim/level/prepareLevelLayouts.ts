/** Apply a level's layout geometry preparation before simulation or QA tools construct district worlds. */
import type { DistrictLayout } from '../../content/districts/types';
import { type LevelCarryIn, type LevelId } from './level';
import { declaredSupplier, levelPackage } from './levelRegistry';

export function prepareLevelLayouts(
  level: LevelId,
  layouts: DistrictLayout[],
  aftermath: LevelCarryIn['aftermath'] = null,
): DistrictLayout[] {
  const prepare = levelPackage(level)?.hooks?.layout?.geometry?.prepare;
  if (!prepare) return layouts;
  const aftermathLayout = declaredSupplier('aftermathLayout', level);
  return prepare(layouts, aftermathLayout ? { carry: aftermath, aftermathLayout } : { carry: aftermath });
}

/** Prepare a level's layouts with the carry-in from its standard campaign preset. */
export function preparePresetLayouts(level: LevelId, layouts: DistrictLayout[]): DistrictLayout[] {
  const policy = levelPackage(level)?.campaign;
  const aftermath = policy?.carryIn?.(policy.preset?.()).aftermath ?? null;
  return prepareLevelLayouts(level, layouts, aftermath);
}
