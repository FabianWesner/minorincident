/**
 * District art: render-only dressing a level package contributes for a district it owns (night accents, ground aprons,
 * extra ground surfaces, decals), keyed by DistrictId. Shared views (NightAccents, DistrictBuild, Blasts) ask this registry
 * instead of importing level data; the composition root registers the packages' art through src/levels/views.ts.
 */
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { DistrictLayout, Placement } from '../content/districts/types';
import type { AccentSet } from './NightAccents';

/** A ground box [x, y, z, size] in district-local coordinates. */
export type ArtGroundBox = [number, number, number, [number, number, number]];

/** One decal of a district's atlas (wall paint, spent casings), district-local. */
export interface DistrictDecal {
  id: string;
  scene: string;
  cell: number;
  position: [number, number, number];
  yaw: number;
  ground: boolean;
  size: [number, number];
  highOnly?: boolean;
  roof?: boolean;
}

export interface DistrictArt {
  /** Night accents (lamps, flares, render-only fires) of this district in the loaded world; null = none. The first district
   *  art that answers wins (registration order). */
  accents?(world: DistrictWorld, district: DistrictWorld['districts'][number]): AccentSet | null;
  /** Paved aprons, kerbs and puddles (district-local ground boxes). */
  readonly aprons?: {
    readonly paving: readonly ArtGroundBox[];
    readonly kerbs: readonly ArtGroundBox[];
    readonly puddles: readonly ArtGroundBox[];
  };
  /** Extra ground surfaces drawn as asphalt and kept out of the grass (an evacuation lane). */
  surfaces?(placements: readonly Placement[]): DistrictLayout['surfaces'];
  /** Decals of the district's vignettes. */
  decals?(placements: readonly Placement[]): readonly DistrictDecal[];
  /** Placement id of the destructible building whose intact roof keeps its roof decals (`roof`) drawn. */
  readonly decalShelter?: string;
  /** A sweeping searchlight (placement id): its spot beams sweep, and while the focus is inside `landmarkX` (world x
   *  range) and over 40 m away, a thin distant beam keeps it legible as a landmark. */
  readonly searchlight?: { readonly placement: string; readonly landmarkX: readonly [number, number] };
}

let arts: readonly (readonly [string, DistrictArt])[] = [];

/** Called once by the composition root (src/levels/views.ts) with every package's district art, in priority order. */
export function registerDistrictArt(all: readonly (readonly [string, DistrictArt])[]): void {
  arts = all;
}

/** Every registered district art in registration order. */
export function districtArts(): readonly (readonly [string, DistrictArt])[] {
  return arts;
}

/** The art of one district, if a level contributes any. */
export function districtArt(id: string): DistrictArt | undefined {
  return arts.find(([district]) => district === id)?.[1];
}
