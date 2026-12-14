import table from './lightAnchors.json' with { type: 'json' };
import manifest from '../assets/manifest.json' with { type: 'json' };
import { glbId, type LightAnchor } from './lights';
import { productionIds } from '../assets/productionIds';
import { dCos, dSin } from '../core/deterministicMath';

const anchors = table as unknown as Record<string, LightAnchor[]>;
const anchorIds = new Map(
  (manifest as { id: string; glb?: string; lightAnchorId?: string }[]).map(asset => [
    asset.id,
    asset.lightAnchorId ?? (asset.glb ? glbId(asset.glb) : undefined),
  ]),
);
/** Light anchors are owned by the placement even when the mesh is shared. */
export function anchorsFor(assetId: string): LightAnchor[] {
  const id = anchorIds.get(productionIds[assetId] ?? assetId);
  return id ? (anchors[id] ?? []) : [];
}
/** Asset-frame anchor → world, for a placement at `position` with yaw (three's rotation.y) and scale. */
export function placeAnchor(
  a: LightAnchor,
  position: readonly number[],
  yaw: number,
  scale: readonly number[] = [1, 1, 1],
): { position: [number, number, number]; direction: [number, number, number] } {
  const c = dCos(yaw),
    s = dSin(yaw),
    [x, y, z] = [a.position[0] * scale[0], a.position[1] * scale[1], a.position[2] * scale[2]],
    [dx, dy, dz] = a.direction;
  return {
    position: [position[0] + x * c + z * s, position[1] + y, position[2] - x * s + z * c],
    direction: [dx * c + dz * s, dy, -dx * s + dz * c],
  };
}
/** Stable anchor identity, shared by simulation state and every streamed LOD. */
export const placedLightId = (district: string, origin: readonly number[], placement: string, anchor: string): string =>
  `${district}@${origin.join(',')}/${placement}/${anchor}`;
export interface PlacedLight {
  id: string;
  placementId: string;
  assetId: string;
  group: string;
  anchor: LightAnchor;
  position: [number, number, number];
  direction: [number, number, number];
  ground: number;
  on: boolean;
  /** Render-only dressing light (Placement.decorLights). */
  decor?: boolean;
}
