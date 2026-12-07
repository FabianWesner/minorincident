import { levelIds, type LevelId } from '../sim/level/level';

/** Presentation only: an ordinal for level labels. */
export function levelOrdinal(id: LevelId): number {
  let ordinal = 0;
  for (const candidate of levelIds) {
    ordinal++;
    if (candidate === id) return ordinal;
  }
  throw new Error(`Unknown level: ${id}`);
}
