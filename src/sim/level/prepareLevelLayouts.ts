/** Apply a level's layout geometry preparation before simulation or QA tools construct district worlds. */
import type { DistrictLayout } from '../../content/districts/types';
import { type LevelCarryIn, type LevelId } from './level';
import { declaredSupplier, levelPackage } from './levelRegistry';
import { withCanonicalScales } from '../../content/districts/canonicalScale';

export function prepareLevelLayouts(
  level: LevelId,
  layouts: DistrictLayout[],
  aftermath: LevelCarryIn['aftermath'] = null,
): DistrictLayout[] {
  // One size per object type in every level (PO 12-17, src/content/districts/canonicalScale.json), before the level's own edits.
  layouts = layouts.map(withCanonicalScales);
  const geometry = levelPackage(level)?.hooks?.layout?.geometry;
  const prepare = geometry?.prepareWithAftermath;
  if (prepare) {
    const aftermathLayout = declaredSupplier('aftermathLayout', level);
    if (!aftermathLayout) throw new Error(`Missing declared aftermathLayout reader for ${level}`);
    return prepare(layouts, { carry: aftermath, aftermathLayout }).map(withCanonicalScales);
  }
  const ordinaryPrepare = geometry?.prepare;
  // ... and after them, for the pieces the level dressing adds.
  return (ordinaryPrepare ? ordinaryPrepare(layouts, { carry: aftermath }) : layouts).map(withCanonicalScales);
}

/** Prepare a level's layouts with the carry-in from its standard campaign preset. */
export function preparePresetLayouts(level: LevelId, layouts: DistrictLayout[]): DistrictLayout[] {
  const policy = levelPackage(level)?.campaign;
  const aftermath = policy?.carryIn?.(policy.preset?.()).aftermath ?? null;
  return prepareLevelLayouts(level, layouts, aftermath);
}
