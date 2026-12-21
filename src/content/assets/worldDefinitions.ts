import manifest from '../../assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../assets/types';
export type WorldAssetDef = AssetDef & { world: NonNullable<AssetDef['world']> };
/** The canonical manifest remains the only source of asset dimensions and status. */
export const worldAssets: Record<string, WorldAssetDef> = Object.fromEntries(
  (manifest as AssetDef[]).filter((asset): asset is WorldAssetDef => !!asset.world).map(asset => [
    asset.id,
    asset.world.footprint ? { ...asset, dimensions: asset.world.footprint } : asset,
  ]),
);
/** Wall fragments are dressing, with no world collision entry, but still occlude the street. */
export const wallDressing = new Set((manifest as AssetDef[]).filter(a => !a.world && a.sockets.includes('wallAttachSocket')).map(a => a.id));
/** Structural barriers use the foreground fragment cut even when a short span misses the subject sample rays. */
export const isStructuralOccluder = (id: string): boolean => /(?:fence|wall)/i.test(id);

/** Authored routine furniture, including placeholder assets without world collision data. */
export const routineAssets: Readonly<Record<string, Pick<AssetDef, 'routineFlowerBed' | 'routineSeat'>>> = Object.fromEntries(
  (manifest as AssetDef[]).filter(asset => asset.routineFlowerBed || asset.routineSeat).map(asset => [asset.id, asset]),
);
