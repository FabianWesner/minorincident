import { assetView } from '../../assets/viewTraits';
import type { Vector3 } from 'three/webgpu';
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

/** Inspect resident wreck mesh contacts against resolved ground. */
export function wreckGroundGaps(
  lodBatches: readonly LodBatch[],
  point: Vector3,
  supportAt: (x: number, z: number) => number | null,
): {
  id: string;
  asset: string;
  decay: string;
  lod: string;
  meshLod: string;
  matrix: number[];
  origin: number[];
  gapCm: number | null;
  contact: number[] | null;
  groundHeight: number | null;
  supportSamples: number;
  contactSamples: number;
}[] {
  const rows: {
    id: string;
    asset: string;
    decay: string;
    lod: string;
    meshLod: string;
    matrix: number[];
    origin: number[];
    gapCm: number | null;
    contact: number[] | null;
    groundHeight: number | null;
    supportSamples: number;
    contactSamples: number;
  }[] = [];
  for (const entry of lodBatches) {
    if (!entry.id.startsWith('veh.') || !(!!assetView(entry.id)?.wreck || entry.decay === 'wrecked' || entry.decay === 'burned')) continue;
    for (const [index, ref] of entry.refs.entries()) {
      const band = entry.bands[index];
      if (!band || typeof ref.userData.placementId !== 'string') continue;
      const batch = band === 'lod0' ? entry.hero : band === 'lod1' ? entry.near : entry.far;
      if (!batch.references.includes(ref) || batch.userData.placeholder) continue;
      ref.updateMatrix();
      const points = batch.contactPoints();
      let gap = Infinity,
        supportSamples = 0,
        contact: number[] | null = null,
        groundHeight: number | null = null;
      for (const point of points) {
        const v = point.copy(point).applyMatrix4(ref.matrix);
        v.x += entry.origin[0];
        v.z += entry.origin[1];
        const ground = supportAt(v.x, v.z);
        if (ground === null) continue;
        supportSamples++;
        if (v.y - ground < gap) {
          gap = v.y - ground;
          contact = v.toArray();
          groundHeight = ground;
        }
      }
      rows.push({
        id: ref.userData.placementId,
        asset: entry.id,
        decay: entry.decay ?? '',
        lod: band,
        meshLod: band === 'lod0' ? entry.heroShown : band,
        matrix: ref.matrix.toArray(),
        origin: [...entry.origin],
        gapCm: Number.isFinite(gap) ? gap * 100 : null,
        contact,
        groundHeight,
        supportSamples,
        contactSamples: points.length,
      });
    }
  }
  return rows;
}
