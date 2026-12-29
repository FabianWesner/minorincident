/** Immutable inputs retained while a level prepares its first visible frame. */
import type { LevelPackage } from '../sim/level/level';
import type { LevelComposition, DistrictLayout } from '../content/districts/types';
export interface PendingWarmup {
  id: string;
  run: NonNullable<NonNullable<LevelPackage['shell']>['warmup']>;
  composition: LevelComposition;
  layouts: DistrictLayout[];
  seed: number;
}
