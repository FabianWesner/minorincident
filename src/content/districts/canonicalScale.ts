import table from './canonicalScale.json' with { type: 'json' };
import type { Aabb, DistrictLayout } from './types';

/**
 * One real-world size per object type in every campaign level (PO 2026-12-17). The layout generator applies the same table
 * (tools/blender/sslib/canonical_scale.py); level dressing authored in TS uses this for the uniform scale of a placement.
 */
export const canonicalScales: Readonly<Record<string, number>> = table.scales;

/** The canonical uniform scale of an asset, or `fallback` for asset types without one. */
export function canonicalScale(assetId: string, fallback = 1): number {
  return canonicalScales[assetId] ?? fallback;
}

/**
 * A layout baked before the canonical sizes or one that cannot be regenerated (frozen D-SUBWAY; D-CORRIDOR, whose committed bake
 * the generator no longer reproduces) brought to them at load: matching placements get the canonical uniform scale, and their visual
 * box and baked colliders are rescaled about the placement's base point. Only shrinks in practice (see canonicalScale.json), so no
 * new overlap appears. Returns a new layout; one without such placements is returned unchanged.
 */
export function withCanonicalScales(layout: DistrictLayout): DistrictLayout {
  const factors = new Map<string, { at: readonly number[]; f: number[] }>();
  for (const p of layout.placements) {
    const k = canonicalScales[p.assetId];
    if (k !== undefined && p.scale.some(v => v !== k)) factors.set(p.id, { at: p.position, f: p.scale.map(v => k / v) });
  }
  if (!factors.size) return layout;
  const box = (b: Aabb, { at, f }: { at: readonly number[]; f: number[] }): Aabb => ({
    min: [0, 1, 2].map(i => at[i] + (b.min[i] - at[i]) * f[i]) as Aabb['min'],
    max: [0, 1, 2].map(i => at[i] + (b.max[i] - at[i]) * f[i]) as Aabb['max'],
  });
  return {
    ...layout,
    placements: layout.placements.map(p => {
      const g = factors.get(p.id),
        k = canonicalScales[p.assetId];
      return g ? { ...p, scale: [k, k, k], visualAabb: box(p.visualAabb, g) } : p;
    }),
    colliders: layout.colliders.map(c => {
      const g = factors.get(c.id.split('/')[0]);
      return g ? { ...c, aabb: box(c.aabb, g) } : c;
    }),
  };
}
