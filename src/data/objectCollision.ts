/** Runtime blocking classification for the props, vehicles and decay pieces placed by levels.
 * `manifest.world.solid` stays the authoring/layout softness and occlusion hint (the generated
 * district builders use it for dressing clearance); this table is the player-facing answer:
 * anything not listed as walk-through blocks, either through its baked collider or its existing
 * `pushableProps` physics body. */
import manifest from '../assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../assets/types';

const assets = manifest as AssetDef[];
const dimensions = new Map(assets.map(asset => [asset.id, asset.dimensions]));
const manifestSolid = new Map(assets.map(asset => [asset.id, !!asset.world?.solid]));

/** Flat or low clutter, ground damage and loose tokens the courier steps over (never colliders). */
export const walkThroughObjects: ReadonlySet<string> = new Set([
  'decay.body-bag',
  'decay.broken-glass',
  'decay.crater',
  'decay.dropped-belongings',
  'prop.carpet',
  'prop.flower',
  'prop.pallet',
  'prop.l10-corpse-back',
  'prop.l10-corpse-crumple',
  'prop.l10-corpse-side',
  'prop.l10-quarantine-tape',
  'prop.l10-shovel',
  'util.flashlight',
  'util.radio',
]);

export const objectDimensions = (assetId: string) => dimensions.get(assetId);

/** Whether a placed object is physical (MUST BLOCK or PUSHABLE) in the simulation. */
export function solidObject(assetId: string): boolean {
  if (walkThroughObjects.has(assetId)) return false;
  if (/^(prop|decay|veh)\./.test(assetId)) return true;
  return manifestSolid.get(assetId) ?? false;
}
