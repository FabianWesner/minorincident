/** Limit distinct night-fill material variants while retaining a deterministic grouping. */
export function nightFillVariant(fill: 'plain' | 'heavy' | 'armored', budget: number): number {
  const rank = { plain: 0, heavy: 1, armored: 2 }[fill];
  return Math.min(rank, Math.max(0, Math.floor(budget) - 1));
}
