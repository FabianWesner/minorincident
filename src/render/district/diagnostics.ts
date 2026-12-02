/** Read-only snapshots of selected and drawn district LODs for diagnostics. */
import type { LodBatch } from './DistrictBuild';
import type { Lod } from '../lodPolicy';

export function districtLodState(
  lodBatches: readonly LodBatch[],
): { assetId: string; origin: [number, number]; position: [number, number, number]; lod: Lod | 'culled' }[] {
  return lodBatches.flatMap(entry =>
    entry.refs.map(ref => ({
      assetId: entry.id,
      origin: entry.origin,
      position: ref.position.toArray() as [number, number, number],
      lod: entry.hero.references.includes(ref)
        ? ('lod0' as const)
        : entry.near.references.includes(ref)
          ? ('lod1' as const)
          : entry.far.references.includes(ref)
            ? ('lod2' as const)
            : ('culled' as const),
    })),
  );
}
/** Placements drawn this frame from a coarser mesh than the band selected for them (the tier's real mesh has not arrived,
 * so a placeholder is shown). `lod` is the selected band, `shown` the mesh actually drawn. */
export function districtPlaceholderDraws(
  lodBatches: readonly LodBatch[],
): { assetId: string; lod: Lod; shown: Lod; x: number; z: number }[] {
  const out: { assetId: string; lod: Lod; shown: Lod; x: number; z: number }[] = [];
  for (const entry of lodBatches)
    for (const [lod, batch, shown] of [
      ['lod0', entry.hero, entry.heroShown],
      ['lod1', entry.near, entry.nearLoaded ? 'lod1' : 'lod2'],
    ] as const) {
      if (shown === lod || !batch.references.length) continue;
      for (const ref of batch.references)
        out.push({ assetId: entry.id, lod, shown, x: ref.position.x + entry.origin[0], z: ref.position.z + entry.origin[1] });
    }
  return out;
}
