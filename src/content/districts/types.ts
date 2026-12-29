import type { TimeOfDay } from '../../data/timeOfDay';
import type { SandboxMissionId } from '../../core/ids';
import type { LevelId } from '../../sim/level/level';
export const districtIds = ['D-RES', 'D-MAIN', 'D-SCHOOL', 'D-SHOP', 'D-CIVIC', 'D-PARK', 'D-ZOO', 'D-EDGE'] as const;
/** District. Not in `districtIds`: that list is the campaign set iterated by the district/decay suites. */
export const groveDistrictId = 'D-GROVE' as const;
/** E21 corridor district (the three parallel avenues). Like D-GROVE it is not in `districtIds`. */
export const corridorDistrictId = 'D-CORRIDOR' as const;
/** E22 Fairhaven downtown (the safe city that falls). Like D-GROVE it is not in `districtIds`. */
export const fairDistrictId = 'D-FAIR' as const;
export const subwayDistrictId = 'D-SUBWAY' as const;
export const subwayExitViewAnchorId = 'exit-view';
export const crossingDistrictId = 'D-CROSSING' as const;
export const cureDistrictId = 'D-CURE' as const;
export type DistrictId =
  | (typeof districtIds)[number]
  | typeof groveDistrictId
  | typeof corridorDistrictId
  | typeof fairDistrictId
  | typeof subwayDistrictId
  | typeof crossingDistrictId
  | typeof cureDistrictId;
/** Districts that run the outbreak rules (sight-only infected brain, pedestrian outbreak layer, corgi). */
export const outbreakDistrictIds: readonly DistrictId[] = [groveDistrictId, corridorDistrictId, fairDistrictId, subwayDistrictId];
export const isOutbreakDistrict = (id: string): boolean => (outbreakDistrictIds as readonly string[]).includes(id);
/** World decay only; independent of render quality (high/low). */
export const worldTiers = [0, 1, 2, 3, 4, 5, 6] as const;
export type Tier = (typeof worldTiers)[number];
export const isWorldTier = (value: unknown): value is Tier =>
  typeof value === 'number' && (worldTiers as readonly number[]).includes(value);
export type Point = [number, number];
export interface PlacementTransform {
  position: [number, number, number];
  yaw: number;
}
export interface Aabb {
  /** Oriented planar collision footprint; bounds remain the broad phase. */
  navFootprint?: { x: number; z: number; halfX: number; halfZ: number; yaw: number };
  /** Obstacle on an elevated route, retained by planar navigation despite its height. */
  navBlocker?: boolean;
  /** Streamed set dressing: a physics static that blocks the player, but no AI nav/cover wall (keeps the crowd sim cost and routes unchanged). */
  physicsOnly?: boolean;
  /** Crowd/route navigation only: no physics collider, so the courier's body is never stopped by it (walkway lane edges). */
  navOnly?: boolean;
  min: [number, number, number];
  max: [number, number, number];
}
export interface Placement extends PlacementTransform {
  /** Explicit opt-in; protected story objects retain their authored collision and appearance. */
  destruction?: import('../../content/assets/destructionModel').DestructionPolicy;
  /** Reviewed navigation obstruction: use the authored box yaw instead of its conservative collision proxy. */
  orientedFootprint?: boolean;
  /** Bolted furniture keeps a prop body/seat anchor but cannot be pushed out of its authored position. */
  fixed?: boolean;
  navBlocker?: boolean;
  /** Tuning applied to every authored light anchor of this placement (a brighter flood, a damaged flicker). */
  lightAnchor?: Partial<import('../../data/lights').LightAnchor>;
  /** Set dressing: its light anchors render (pools, emissives) but are not sim lamps, so infected sight and the sim cost stay unchanged. */
  decorLights?: boolean;
  /** Render-only decor (src/sim/district/decor.ts, authored by the level packages): drawn, but no collider, pushable body or nav footprint. */
  decor?: boolean;
  /** Decor that still blocks the courier: a physics-only static (no AI nav/cover wall, no pushable). Used by crossing scenes. */
  decorSolid?: boolean;
  /** Finale-only recovery for a substantial authored prop whose shared look collision key is missing. */
  l10Solid?: boolean;
  /** Optional loose scatter omitted on low quality; story cores never set this flag. */
  highOnly?: boolean;
  /** Painted wall atlas cell (0–11), attached to an existing wall instance. */
  paintedMessage?: number;
  /** Spent-casing pair, drawn from the same story atlas. */
  shellCasings?: boolean;
  /** Cold ash at an abandoned camp; shares the story decal atlas and emits no light. */
  coldCampfire?: boolean;
  /** Road-life dressing: its night light points are drawn by NightAccents.cureAccents. */
  roadLife?: boolean;
  /** Field dressing (look-l10-l8-2): `camp` lights a campfire at `fireAt` and a lantern, `wreckfire` keeps the wreck burning; drawn by NightAccents.cureAccents. */
  fieldLight?: 'camp' | 'wreckfire' | 'flood';
  fireAt?: [number, number];
  id: string;
  assetId: string;
  /** Optional baked collision record; visuals still use assetId (annex rubble opts in without rebaking). */
  collisionId?: string;
  scale: [number, number, number];
  minTier: Tier;
  maxTier: Tier;
  allowRoad: boolean;
  lightGroup: string;
  visualAabb: Aabb;
  /** Optional per-instance colour multiplier (house walls); batches stay shared, colour is an instance attribute. */
  tint?: string;
  /** Army checkpoint boom starts raised; the mission owns its dynamic arm blocker. */
  boomOpen?: boolean;
  /** Optional reviewed decay variant of the asset (manifest `decayVariants`: `w2`/`w3` buildings, `wrecked` vehicles). */
  decay?: string;
}
export interface StaticCollider {
  /** Low GLB paving/steps support feet without blocking planar navigation. */
  walkable?: boolean;
  /** Authored deck placement when this walkable surface follows a smooth analytic ramp instead of this box top. */
  rampSurface?: { position: [number, number, number]; yaw: number };
  id: string;
  aabb: Aabb;
  minTier: Tier;
  maxTier: Tier;
}
/** Versioned Blender export. Positions are game-space metres (+Y up), independent of gameplay. */
export interface DistrictLayout {
  version: 1;
  district: DistrictId;
  title: string;
  geometryHash: string;
  bounds: Point[];
  roads: {
    nodes: { id: string; point: Point }[];
    edges: {
      id: string;
      start: string;
      end: string;
      points: Point[];
      laneWidth: number;
    }[];
  };
  /** Shared E32 stream cells; positions and IDs are stable across region handoffs. */
  terrainChunks?: { id: string; origin: Point; size: number }[];
  placements: Placement[];
  anchors: Record<string, PlacementTransform>;
  /** Named gameplay polygons (no-bicycle zones, car-wash bay); outbreak districts only. */
  zones?: Record<string, Point[]>;
  buildings: { id: string; assetId: string; aabb: Aabb; label: string }[];
  colliders: StaticCollider[];
  walkable: { cellSize: number; excluded: Point[][] };
  lawns: { min: Point; max: Point }[];
  /** Non-solid, baked micro-dressing; retained for density/composition validation. */
  decorations?: { kind: string; position: [number, number, number] }[];
  lightGroups: { id: string; offAt: Tier }[];
  acousticZones: { id: string; preset: string; polygon: Point[] }[];
  surfaces: {
    surface: 'asphalt' | 'grass' | 'wood' | 'tile' | 'metal' | 'gravel';
    /** Top of authored paving boxes; absent on older exports and flat semantic zones. */
    height?: number;
    polygon: Point[];
  }[];
  layers: { tier: Tier; remove: string[]; disableLights: string[] }[];
}
export type PositionRef = { anchor: string } | { x: number; z: number };
/** An authoring reference, resolved and validated against the exported anchor table at load. */
export const anchor = (name: string): PositionRef => ({ anchor: name });
export interface DistrictGameplay {
  id: DistrictId;
  /** The corgi is safe here: it cannot be hurt, has no courage bar and warns instead of fighting (spec 5.8). */
  companionSafe?: boolean;
  /** The town of the living morning population and its refuge doors (src/sim/district/GrovePopulation.ts). */
  morningTown?: boolean;
  /** Stable neutral labels stored on civilian schedules for this district's routines. */
  populationRoutines?: {
    readonly walk: string;
    readonly look: string;
    readonly chat: string;
    readonly seat: string;
    readonly flowers: string;
    readonly haven: string;
  };
  /** Landmark anchors and interaction-clearance anchors for morning population placement. */
  populationLandmarks?: { readonly garage: string; readonly lab: string; readonly fireStation: string };
  populationClearAnchors?: readonly string[];
  playerStart: PositionRef;
  spawns: PositionRef[];
  spawnVolumes: { center: PositionRef; radius: number }[];
  triggers: { id: string; position: PositionRef; radius: number }[];
  objectives: { id: string; position: PositionRef }[];
  interactables: { id: string; position: PositionRef }[];
  /** E11 runtime objects, distinct from E10's landmark placement markers. */
  barricades?: import('../../sim/interact/Barricades').BarricadeSlot[];
  interactions?: import('../../sim/district/loader').InteractionPlacements;
  civilianRoutes: PositionRef[][];
  safePoints: PositionRef[];
  photoSpots: {
    name: string;
    target: PositionRef;
    offset: [number, number, number];
  }[];
  decay: {
    tier: Tier;
    blockers: Aabb[];
    fires: { position: PositionRef; radius: number; damagePerSecond: number }[];
    powerOut: string[];
  }[];
  /** The district's retune of an authored light anchor of a placement without its own `lightAnchor` (src/data/placedLights.ts). */
  retuneLight?(placement: Placement, anchor: import('../../data/lights').LightAnchor): import('../../data/lights').LightAnchor;
}
/** Composition owns world placement/tier/light and gameplay overrides; missions remain in E12. */
export interface LevelComposition {
  id: LevelId | SandboxMissionId;
  tier: Tier;
  timeOfDay: TimeOfDay;
  districts: {
    id: DistrictId;
    origin: Point;
    overrides?: Partial<
      Pick<DistrictGameplay, 'playerStart' | 'spawns' | 'triggers' | 'objectives' | 'interactions' | 'barricades' | 'photoSpots'>
    >;
    /** Scene Lab: full gameplay record for a synthetic layout (replaces `districtGameplay[id]`). */
    gameplay?: DistrictGameplay;
  }[];
  /** Scene Lab (src/debug/scenelab): an isolated, synthetic composition. Static instances come from the
   * layout placements (not the baked GLB), crowns from the asset definitions; `glb` keeps the baked district
   * ground, otherwise a flat `ground` plane (palette token) is drawn. `courier` selects the hero look. */
  scene?: {
    glb: boolean;
    ground: 'grass' | 'asphalt' | 'sidewalk';
    perimeter: boolean;
    courier: boolean;
    candidate?: 'corgi' | 'corgi-bark' | 'courier';
  };
}
