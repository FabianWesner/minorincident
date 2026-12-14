/**
 * District art: render-only dressing a level package contributes for a district it owns (night accents,
 * extra ground surfaces, decals), keyed by DistrictId. Shared views (NightAccents, DistrictBuild, Blasts) ask this registry
 * instead of importing level data; the composition root registers the packages' art through src/levels/views.ts.
 */
import type { BufferGeometry, Group, Material, Object3D } from 'three/webgpu';
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { DistrictLayout, Placement } from '../content/districts/types';
import type { AccentSet } from './NightAccents';
import type { Foliage } from './Foliage';
import type { Materials } from './Materials';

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

/** What a district art build hook gets while the district view assembles one district. */
export interface DistrictArtBuild {
  readonly world: DistrictWorld;
  readonly district: DistrictWorld['districts'][number];
  readonly materials: Materials;
  readonly foliage: Pick<Foliage, 'addCrowns'>;
  /** Materials the hook creates; the district view disposes them with the district. */
  readonly ownedMaterials: Material[];
  /** Keep a built part under a key; the level's views find it with `DistrictView.artParts(key)` and pose it. */
  keep(key: string, part: Object3D): void;
}

export type PlantingBed = readonly [west: number, east: number, north: number, south: number, attempts: number];
export interface DistrictArt {
  readonly groundCover?: readonly PlantingBed[];
  /** Lower and upper blade text, in district-local coordinates. */
  streetNames?(x: number, z: number): readonly [string, string];
  /** Night accents (lamps, flares, render-only fires) of this district in the loaded world; null = none. The first district
   *  art that answers wins (registration order). */
  accents?(world: DistrictWorld, district: DistrictWorld['districts'][number]): AccentSet | null;
  /** Extra ground surfaces drawn as asphalt and kept out of the grass (an evacuation lane). */
  surfaces?(placements: readonly Placement[]): DistrictLayout['surfaces'];
  /** Decals of the district's vignettes. */
  decals?(placements: readonly Placement[]): readonly DistrictDecal[];
  /** Placement id of the destructible building whose intact roof keeps its roof decals (`roof`) drawn. */
  readonly decalShelter?: string;
  /** A sweeping searchlight (placement id): its spot beams sweep, and while the focus is inside `landmarkX` (world x
   *  range) and over 40 m away, a thin distant beam keeps it legible as a landmark. */
  readonly searchlight?: { readonly placement: string; readonly landmarkX: readonly [number, number] };
  /** The decal atlas the district's decals sample (4x4 cells). */
  readonly decalAtlas?: string;
  /** Edits one baked layout scene of the district before it is frozen (cut or split merged geometry, swap a material);
   *  returns the geometry it created. */
  bakedLayout?(scene: Object3D, build: DistrictArtBuild): BufferGeometry[];
  /** Hand-built dressing added to the district root after its baked ground; returns the geometry it created. */
  dressing?(root: Group, build: DistrictArtBuild): BufferGeometry[];
  /** A sunken stretch the backdrop plane must leave open, district-local [x0, x1, z0, z1]. */
  readonly backdropHole?: readonly [number, number, number, number];
  /** The district supplies the complete visible ground. Stream the original cells for support heights only. */
  readonly heightOnlyTerrain?: boolean;
  /** Scatter index of a decor placement (LOW draws only the even ones); undefined = not scattered. */
  scatterIndex?(placementId: string): number | undefined;
  /** The courier reveal uses the clean silhouette cut and the wide keep band in this district, except west of
   *  `plainBelowX` (world x), where the ordinary feathered cut keeps the reveal free of a hard edge. */
  readonly solidReveal?: { readonly plainBelowX: number };
  /** The accent fires were burning before the courier arrived: wreck smoke shows on its first visible frame and a
   *  camera snap reframes it at once. */
  readonly burningOnArrival?: boolean;
  /** Building id prefixes whose facade sign stands free on two posts in front of the building (an entrance marker). */
  readonly freestandingSigns?: readonly string[];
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

/** The first art of one district, if a level contributes any. */
export function districtArt(id: string): DistrictArt | undefined {
  return arts.find(([district]) => district === id)?.[1];
}

/** Every art registered for one district, in registration order (several levels may dress the same district). */
export function artsOf(id: string): DistrictArt[] {
  return arts.flatMap(([district, art]) => (district === id ? [art] : []));
}

/** Every art of the districts a world loads. */
export function loadedArts(world: Pick<DistrictWorld, 'districts'> | null | undefined): DistrictArt[] {
  return world ? world.districts.flatMap(d => artsOf(d.id)) : [];
}
