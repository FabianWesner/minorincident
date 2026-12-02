/** Apply a level's layout geometry preparation before simulation or QA tools construct district worlds. */
import type { DistrictLayout } from '../../content/districts/types';
import type { LevelCarryIn, LevelId } from './level';
import { levelPackage } from './levelRegistry';

export function prepareLevelLayouts(
  level: LevelId,
  layouts: DistrictLayout[],
  aftermath: LevelCarryIn['aftermath'] = null,
): DistrictLayout[] {
  const prepare = levelPackage(level)?.hooks?.layout?.geometry?.prepare;
  return prepare ? prepare(layouts, aftermath) : layouts;
}
