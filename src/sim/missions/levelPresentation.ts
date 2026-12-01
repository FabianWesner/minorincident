/**
 * LevelPresentation: what shared views (src/render, src/ui, src/audio) may ask about the loaded level. Each level
 * package implements it in src/levels/LN/presentation.ts; the views never read `state.lN`, `missions.lN`, the L7/L10
 * world services or a level id themselves. It is headless: every member reads sim state only, so unit tests can call it.
 *
 * The active presentations are those of `world.scenario` and of the loaded mission (`world.missions.def.id`); they are
 * the same level except in Scene Lab fixtures that load a scenario on another composition. Every member keeps the guard
 * its view site had (a scenario test or a mission-state test), so asking both is exact.
 *
 * `LevelViewConfig` holds the static render switches a level sets (warm-up, LOD caps, crowd and audio choices), keyed
 * by the id each view site used before (scenario, composition id or mission id).
 */
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Anchor } from './types';
import type { Mission } from './Mission';
import { levelPackage } from './levelRegistry';
import type { LevelPackage } from './level';

type Point = { x: number; z: number };

/** Static render/UI/audio switches of a level. Every field is optional; `defaultViewConfig` is the value of a world without a level. */
export interface LevelViewConfig {
  /** Full shader warm-up of the level's surface graph at load. */
  readonly fullShaderWarmUp: boolean;
  /** Grove instancing for district props. */
  readonly groveInstancing: boolean;
  /** Cellar colour grade (PostFx flag and the cellar bounds). */
  readonly cellarGrade: boolean;
  /** Departure lighting rig (L7). */
  readonly departureLighting: boolean;
  /** Paced asset loading on HIGH. */
  readonly pacedLoadHigh: boolean;
  /** LOD cap of district views prepared on the route (Infinity = none). */
  readonly routeLodCap: number;
  /** Depth of field post effect (keyed by composition id). */
  readonly dof: boolean;
  /** The courier variant comes from the campaign survivor; hidden behind the menu. */
  readonly courierVariantFromSurvivor: boolean;
  /** The courier wears a headlamp. */
  readonly headlamp: boolean;
  /** Prepare route LODs on every tier. */
  readonly routeLodPrepare: boolean;
  /** The pre-render warms only its own district. */
  readonly soloPreRender: boolean;
  /** Prewarm medkit pickups. */
  readonly prewarmMedkits: boolean;
  /** Prewarm service gates and start the metro on main power. */
  readonly prewarmServiceGates: boolean;
  /** Vehicles reveal prewarm even without a vehicle view. */
  readonly revealPrewarm: boolean;
  /** Cooperative loading while the frame is frozen. */
  readonly cooperativeLoad: boolean;
  /** Skip the post-load play warm-up loop. */
  readonly skipPlayWarmup: boolean;
  /** Radius around the courier whose living infected the reveal disc clears. */
  readonly revealRadiusM: number;
  /** Foreground compile lanes override by backend; undefined = the default. */
  readonly compileLanes?: { readonly webgpu: number; readonly webgl: number };
  /** Ground focus follows the terrain height. */
  readonly groundFocus: boolean;
  /** Lab accident effects (L1). */
  readonly labAccident: boolean;
}

export const defaultViewConfig: LevelViewConfig = {
  fullShaderWarmUp: false,
  groveInstancing: false,
  cellarGrade: false,
  departureLighting: false,
  pacedLoadHigh: false,
  routeLodCap: Infinity,
  dof: false,
  courierVariantFromSurvivor: false,
  headlamp: false,
  routeLodPrepare: false,
  soloPreRender: false,
  prewarmMedkits: false,
  prewarmServiceGates: false,
  revealPrewarm: false,
  cooperativeLoad: false,
  skipPlayWarmup: false,
  revealRadiusM: 3.2,
  groundFocus: false,
  labAccident: false,
};

export interface StoryBubble {
  readonly id: string;
  readonly text: string;
  readonly speakerId?: number;
  readonly until: number;
}

export interface HudCue {
  readonly key: string;
  readonly x: number;
  readonly z: number;
  readonly until: number;
  readonly text?: string;
  readonly kind?: string;
}

/** Occlusion exceptions near the camera target; undefined fields are left as they are. */
export interface LevelOcclusion {
  wholeBuildings?: boolean;
  keepWhole?: string | null;
  keepRoof?: string | null;
  /** An objective point the courier reveal must clear. */
  reveal?: Point;
}

/** Every member is optional and takes the world; a level supplies only what it presents. */
export interface LevelPresentation {
  readonly view?: Partial<LevelViewConfig>;
}

const none: readonly LevelPresentation[] = [];
let memo: { scenario: string | null; mission: string | undefined; list: readonly LevelPresentation[] } | null = null;

/** The presentations of the loaded scenario and mission (deduplicated; empty without a level). */
export function levelPresentations(world: SimWorld): readonly LevelPresentation[] {
  const scenario = world.scenario,
    mission = world.missions?.def.id;
  if (memo && memo.scenario === scenario && memo.mission === mission) return memo.list;
  const a = levelPackage(scenario)?.presentation,
    b = mission !== scenario ? levelPackage(mission)?.presentation : undefined;
  const list = a && b && a !== b ? [a, b] : a ? [a] : b ? [b] : none;
  memo = { scenario, mission, list };
  return list;
}

/** The first non-nullish answer of the active presentations, or undefined. */
export function presented<T>(world: SimWorld, read: (p: LevelPresentation) => T | null | undefined): T | undefined {
  for (const p of levelPresentations(world)) {
    const value = read(p);
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

/** Whether any active presentation answers true. */
export function presentedAny(world: SimWorld, read: (p: LevelPresentation) => boolean | undefined): boolean {
  for (const p of levelPresentations(world)) if (read(p)) return true;
  return false;
}

/** Run a side effect on every active presentation. */
export function eachPresentation(world: SimWorld, run: (p: LevelPresentation) => void): void {
  for (const p of levelPresentations(world)) run(p);
}

const configs = new Map<LevelPackage, LevelViewConfig>();
/** The view config of a level id (scenario, composition or mission id); the defaults for any other id. */
export function levelViewConfig(id: string | null | undefined): LevelViewConfig {
  const pkg = levelPackage(id);
  if (!pkg) return defaultViewConfig;
  let config = configs.get(pkg);
  if (!config) configs.set(pkg, (config = { ...defaultViewConfig, ...pkg.presentation?.view }));
  return config;
}

export type { Anchor, EntitySnapshot, Mission, Point };
