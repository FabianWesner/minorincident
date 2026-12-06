/** Apply a level's layout geometry preparation before simulation or QA tools construct district worlds. */
import type { DistrictLayout } from '../../content/districts/types';
import type { AftermathLayout } from '../district/layoutGeometryStrategy';
import type { LevelCarryIn, LevelId } from './level';
import { levelPackage, levelPackages } from './levelRegistry';

export function prepareLevelLayouts(
  level: LevelId,
  layouts: DistrictLayout[],
  aftermath: LevelCarryIn['aftermath'] = null,
): DistrictLayout[] {
  const prepare = levelPackage(level)?.hooks?.layout?.geometry?.prepare;
  const aftermathLayout = levelPackages().reduce<AftermathLayout | undefined>((found, candidate) => found ?? candidate.aftermathLayout, undefined);
  return prepare ? prepare(layouts, aftermath, aftermathLayout) : layouts;
}

/** Prepare a level's layouts with the carry-in from its standard campaign preset. */
export function preparePresetLayouts(level: LevelId, layouts: DistrictLayout[]): DistrictLayout[] {
  const policy = levelPackage(level)?.campaign;
  const aftermath = policy?.carryIn?.(policy.preset?.()).aftermath ?? null;
  return prepareLevelLayouts(level, layouts, aftermath);
}
