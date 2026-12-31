/**
 * Level presentation contract: what shared views (src/render, src/ui, src/audio) may ask about the loaded level, grouped
 * by concept (camera, courier, lighting, district, story, objective, HUD, story vehicle, effects, audio), plus the static
 * switches of `LevelViewConfig` (loading, district, lighting, camera, courier, HUD, actors, effects, crowd, audio). Each
 * level package implements it in src/levels/LN/presentation.ts; the views never read `state.lN`, `missions.lN`, the
 * L7/L10 world services or a level id themselves. It is headless: every member reads sim state only, so unit tests can
 * call it. Views resolve it through the world's one level binding, `world.level` (`presentationOf`, `viewConfigOf`).
 */
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { Anchor } from '../sim/missions/types';
import type { Mission } from '../sim/missions/Mission';
import type { LevelPackage } from '../sim/level/level';

import { defaultViewConfig, type AccentFire, type LevelViewConfig, type LevelViewSettings } from './levelViewConfig';
export * from './levelViewConfig';

type Point = { x: number; z: number };

/** A story bubble over its speaker (id 0: centred caption). */
export interface StoryBubble {
  readonly id: number;
  readonly text: string;
  readonly at: number;
  readonly until: number;
}

/** A follower alarm (a survivor attacked, lost or waiting), shown at its source. */
export interface AlarmCue {
  readonly key: string;
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly text: string;
  readonly until: number;
  readonly kind: string;
}

/** A point the objective guidance uses (anchor with optional height and trigger radius). */
export interface MarkerPoint {
  readonly x: number;
  readonly z: number;
  readonly y?: number;
  readonly radius?: number;
}

/** The HUD survivor line and cue pin of a level that escorts or searches for people. */
export type SurvivorPanel =
  /** A persistent cue to one person (regroup, a straggler); `keepPin` leaves the cue pin as it was. */
  | { readonly kind: 'wait'; readonly target: EntitySnapshot | undefined; readonly keepPin?: boolean }
  /** A boarding count with the next person to find and who is still waiting. */
  | {
      readonly kind: 'boarding';
      readonly count: string;
      readonly target?: { readonly id: number; readonly x: number; readonly z: number; readonly name: string };
      readonly waiting?: string;
    }
  /** Nothing to show; `clear` also empties the texts. */
  | { readonly kind: 'none'; readonly clear?: boolean }
  /** The search: found count, the heard ping and the prompt of a hiding place in reach. */
  | {
      readonly kind: 'search';
      readonly visible: boolean;
      readonly countHidden: boolean;
      readonly count: string;
      readonly cue: { readonly key: string; readonly x: number; readonly z: number; readonly until: number } | undefined;
      readonly prompt: string;
      /** Radar voice marks: heard signs of life kept until found (pulsing while sounding), and a faint edge hint. */
      readonly signs?: readonly RadarVoiceSign[];
    };

/** A sign of life on the radar: `heard` sits at the source (edge-clamped beyond range), `hint` shows only a direction at the edge. */
export interface RadarVoiceSign {
  readonly key: string;
  readonly x: number;
  readonly z: number;
  readonly kind: 'heard' | 'hint';
  readonly active: boolean;
}

/** Occlusion exceptions near the camera target; undefined fields are left as they are. */
export interface LevelOcclusion {
  wholeBuildings?: boolean;
  keepWhole?: string | null;
  keepRoof?: string | null;
  /** An objective point the courier reveal must clear. */
  reveal?: Point;
}

/** Who the people of the story are (the figures of the crowd). */
export interface CastPresentation {
  /** The look of somebody the story names; it takes precedence over a shared civilian outfit. */
  identity?(world: SimWorld, entity: EntitySnapshot): string | undefined;
  /** Looks the story can show here; `first`: needed at once from the current checkpoint, before there are entities to scan; `soon`: loaded right after the opening, unless somebody in sight needs it earlier. */
  looks?(world: SimWorld): readonly { readonly look: string; readonly first?: boolean; readonly soon?: boolean }[];
}

/** Camera and story framing (GameView). */
export interface CameraPresentation {
  /** The courier rides as a passenger in a scripted vehicle (the camera widens like driving). */
  ridesAsPassenger?(world: SimWorld): boolean;
  /** Occlusion exceptions near the courier. */
  occlusion?(world: SimWorld, at: Point): LevelOcclusion | undefined;
}

/** Lighting and grade. */
export interface LightingPresentation {
  /** Visit-specific fire columns whose sources change as the story progresses. */
  fireSources?(world: SimWorld): readonly AccentFire[];
  /** The courier is inside the cellar (indoor grade). */
  indoor?(world: SimWorld): boolean;
}

/** Story bubbles, captions and speaking actors (HUD, NPC and crowd views). */
export interface StoryPresentation {
  /** The story bubble. */
  bubble?(world: SimWorld): StoryBubble | null | undefined;
  /** A subtitle's caption text (the bus driver's live line). */
  caption?(world: SimWorld, id: string, text: string): string | undefined;
  /** The actor speaks the current in-person subtitle line (called only while a subtitle runs). */
  speaking?(world: SimWorld, id: number): boolean;
  /** When each line may be said, by line id: what is urgent, and what makes a line come too late. */
  readonly lines?: Readonly<Record<string, StoryLineRule>>;
  /** The level's ending after its final release (a playable stretch, title, credits, thanks); undefined = none running. */
  ending?(world: SimWorld): LevelEnding | undefined;
}

/** A line without a rule is said in its turn, however late. */
export interface StoryLineRule {
  /** It goes first. */
  readonly urgent?: boolean;
  /** Seconds it may wait behind others. */
  readonly waitsS?: number;
  /** What it says is still the case. */
  holds?(world: SimWorld): boolean;
}

/** The ending phase and its own presentation clock (ticks since the phase began). */
export interface LevelEnding {
  readonly phase: 'playable' | 'title' | 'credits' | 'thanks' | 'done';
  readonly phaseTicks: number;
}

/** Objective guidance, markers and the retry/result cards (mission-bound members take the mission). */
export interface ObjectivePresentation {
  /** The objective line for the active step (fallback = the step text); undefined = the step text. */
  text?(mission: Mission, fallback: string): string | undefined;
  /** The destination marker; undefined = the default (the anchor the mission marker names). */
  marker?(mission: Mission): MarkerPoint | null | undefined;
  /** The result card. `campaignEnd`: the detail becomes the campaign summary and the button 'Credits' when no level follows. */
  resultCard?(mission: Mission): { title: string; detail: string; button: string; campaignEnd?: boolean } | undefined;
  /** Overrides for the shared end-of-level stats (presentation/resultStats.ts): a number replaces, null hides the row. */
  resultStats?(mission: Mission): import('./resultStats').LevelResultStats | undefined;
}

/** HUD bars, cues, the minimap and interaction prompts. */
export interface HudPresentation {
  /** A follower alarm. */
  alarm?(world: SimWorld): AlarmCue | null | undefined;
  /** The survivor line and cue pin; undefined: the level shows none of it (and leaves the panel). */
  survivorPanel?(world: SimWorld, at: Point): SurvivorPanel | undefined;
}

/** Text and accessibility attributes consumed uniformly by the durability panel. */
export interface VehicleDurabilityReadout {
  label: string;
  valueText: string;
  attributes: Readonly<Record<string, string>>;
}
/** Physical smoke column parameters consumed uniformly by the shared emitter. */
export interface VehicleSmokeColumn {
  rate: number;
  size: number;
  shade: number;
  trail: number;
}
/** Story vehicles (VehicleView, EntityAssets). */
/** Shared ordinary wording; authored readouts may override presentation without copying this formatter. */
export function ordinaryVehicleReadout(entity: EntitySnapshot): VehicleDurabilityReadout {
  const warning = Math.max(0, Math.min(1, entity.health.current / entity.health.max)) <= 0.25;
  return {
    label: `APC armor ${Math.ceil(entity.health.current)} / ${entity.health.max}${warning ? ' · CRITICAL' : ''}`,
    valueText: `${Math.ceil(entity.health.current)} of ${entity.health.max}`,
    attributes: { 'data-stage': '0', 'data-floor': 'false', 'data-warning': String(warning) },
  };
}
export interface VehiclePresentation {
  /** Whether ordinary headlight acceptance applies to this authored damage stage. */
  headlightsExpected?(entity: EntitySnapshot): boolean;
  /** Authored exhaust column; undefined contributes no persistent column. */
  smokeColumn?(entity: EntitySnapshot, low: boolean): VehicleSmokeColumn | undefined;
  /** Run ordinary damage bursts unless the authored vehicle supplies another damage presentation. */
  damageEffects?(entity: EntitySnapshot | undefined, ordinary: () => void): void;
  /** Authored durability wording; undefined keeps the ordinary health readout. */
  durabilityReadout?(entity: EntitySnapshot): VehicleDurabilityReadout | undefined;
  /** Authored exit prompt; undefined keeps the ordinary get-out prompt. */
  exitHint?(entity: EntitySnapshot): string | undefined;
  /** Authored visibility overrides applied to ordinary door markers and chassis smoke. */
  damageVisibility?(entity: EntitySnapshot): { door: boolean; smoke: boolean } | undefined;
  /** 0..1 authored rumble under the vehicle (rumble/boost strips): the ride feel buzzes the body, cab and audio. */
  rumble?(entity: EntitySnapshot): number;
  /** Story actors seated in a scripted coach (`prewarm`: everyone who may board); undefined: not a story coach. */
  coachRoster?(world: SimWorld, coachId: number, prewarm: boolean): readonly number[] | undefined;
}

/** Common effect capabilities supplied while an authored actor cue is evaluated. */
export interface ActorCueHost {
  readonly tick: number;
  readonly last: number;
  readonly low: boolean;
  readonly flashReduction: boolean;
  ground(x: number, z: number): number;
  shake(amount: number): void;
  smoke(x: number, y: number, z: number, color: number, count: number, size: number, speed: number, lift: number): void;
  mark(attackId: number, index: number): void;
}
/** Per-actor presentation supplied by the owning level. */
export interface ActorPresentation {
  /** Authored attack telegraph sound; undefined retains the model's common cue. */
  telegraphSound?(
    entity: EntitySnapshot,
    event: Extract<import('../sim/world/types').GameEvent, { type: 'telegraph' }>,
  ): string | undefined;
  /** Whether authored Alpha clips apply; undefined keeps the common clip scheduler. */
  usesAlphaMoves?(entity: EntitySnapshot): boolean | undefined;
  telegraphKind?(
    entity: EntitySnapshot,
    event: Extract<import('../sim/world/types').GameEvent, { type: 'telegraph' }>,
  ): import('../sim/world/types').TelegraphKind | undefined;
  landingRing?(entity: EntitySnapshot, move: import('../data/infected').InfectedSpecialMove | undefined): boolean;
  telegraphShape?(entity: EntitySnapshot, move: import('../data/infected').InfectedSpecialMove | undefined): number | undefined;
  telegraphLength?(
    entity: EntitySnapshot,
    event: Extract<import('../sim/world/types').GameEvent, { type: 'telegraph' }>,
    throwing: boolean,
    directional: boolean,
  ): number | undefined;
  attackCue?(
    entity: EntitySnapshot,
    attack: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>,
    host: ActorCueHost,
  ): boolean;

  /** Authored attack pose that uses physical full-body animation. */
  physicalAttack?(entity: EntitySnapshot, move: import('../data/infected').InfectedSpecialMove): boolean;

  /** Authored body envelope used by common courier intersection geometry. */
  occlusionRadius?(entity: EntitySnapshot): number | undefined;
  /** Authored actors that obscure the courier and call for her locator pin. */
  occludesCourier?(world: SimWorld, camera: { x: number; y: number; z: number }, courier: { x: number; y: number; z: number }): boolean;
  /** Distance to the authored world threat used by view inspection. */
  threatDistance?(world: SimWorld, at: Point): number;

  /** Authored mandatory health-bar policy; undefined uses the shared archetype policy. */
  mandatoryBar?(entity: EntitySnapshot, excluded: ReadonlySet<number>): boolean | undefined;
  /** Authored health-bar dimensions. */
  barDimensions?(entity: EntitySnapshot, width: number, height: number): { width: number; height: number } | undefined;
  traits?(entity: EntitySnapshot):
    | {
        readonly healthBarHidden?: boolean;
        readonly scale?: number;
        readonly boss?: boolean;
        readonly healthBarMandatory?: boolean;
        readonly exposedUntil?: number;
        readonly stalkWeight?: number;
        readonly landingIndex?: number;
      }
    | undefined;
}

/** What shared views may ask about the loaded level, by concept. Every member is optional and takes the world (or the
 * mission); a level supplies only what it presents. */
export interface LevelPresentation {
  /** Static switches (LevelViewConfig, merged over the defaults). */
  readonly config?: LevelViewSettings;
  readonly cast?: CastPresentation;
  readonly camera?: CameraPresentation;
  readonly lighting?: LightingPresentation;
  readonly story?: StoryPresentation;
  readonly objective?: ObjectivePresentation;
  readonly hud?: HudPresentation;
  readonly vehicle?: VehiclePresentation;
  readonly actor?: ActorPresentation;
  /** Level-authored photo review spots exposed to shared camera tools. */
  readonly reviewSpots?: ReviewSpotsPresentation;
}
export interface ReviewSpotsPresentation {
  /** Photo positions contributed by the active level for look-development and QA capture. */
  spots(): readonly { id: string; name: string; x: number; z: number }[];
}

declare module '../sim/level/level' {
  interface LevelPackageViews {
    /** What shared views may ask about this level (this file). */
    readonly presentation?: LevelPresentation;
  }
}

const none: LevelPresentation = {};

/** Anything bound to a level: a SimWorld or a DistrictWorld (`level`), or a mission (`world.level`). */
type LevelBound = { readonly level: LevelPackage | null } | null | undefined;

/** The presentation of the world's level (`world.level`); an empty presentation without a level. */
export function presentationOf(world: LevelBound): LevelPresentation {
  return world?.level?.presentation ?? none;
}

const configs = new Map<LevelPackage, LevelViewConfig>();
/** The view config of a level package, merged over the defaults; the defaults without a package. */
export function levelConfig(pkg: LevelPackage | null | undefined): LevelViewConfig {
  if (!pkg) return defaultViewConfig;
  let config = configs.get(pkg);
  if (!config) {
    const set = pkg.presentation?.config;
    config = Object.fromEntries(
      Object.entries(defaultViewConfig).map(([group, defaults]) => [group, { ...defaults, ...set?.[group as keyof LevelViewConfig] }]),
    ) as unknown as LevelViewConfig;
    configs.set(pkg, config);
  }
  return config;
}

/** The view config of the world's level (`world.level`). */
export function viewConfigOf(world: LevelBound): LevelViewConfig {
  return levelConfig(world?.level);
}

/** Resolves a checkpoint of a level into a short phrase suitable after "Retry from". */
export function checkpointName(level: LevelPackage | null | undefined, checkpoint: string | null): string {
  return levelConfig(level).hud.checkpointNames[checkpoint ?? 'start'] ?? 'the last checkpoint';
}

export type { Anchor, EntitySnapshot, Mission, Point };
