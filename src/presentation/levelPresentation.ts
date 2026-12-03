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
import type { Anchor, ObjectiveDef } from '../sim/missions/types';
import type { Mission } from '../sim/missions/Mission';
import type { LevelPackage } from '../sim/level/level';
import type { LightAnchor } from '../data/lights';

import { defaultViewConfig, type LevelViewConfig, type LevelViewSettings } from './levelViewConfig';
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

/** A sign-of-life ping the HUD shows near its source while it is heard. */
export interface PingCue {
  readonly cue: { readonly key: string; readonly x: number; readonly z: number; readonly text: string; readonly until: number } | undefined;
  /** The ping shows only within this range of the courier. */
  readonly rangeM: number;
  /** Ping window in seconds (fades in and out over it). */
  readonly pingS: number;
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
    };

/** Occlusion exceptions near the camera target; undefined fields are left as they are. */
export interface LevelOcclusion {
  wholeBuildings?: boolean;
  keepWhole?: string | null;
  keepRoof?: string | null;
  /** An objective point the courier reveal must clear. */
  reveal?: Point;
}

/** A light the level adds to the light field this frame (an authored light anchor in world space). */
export type LevelLight = Pick<LightAnchor, 'type' | 'color' | 'intensity' | 'range' | 'angle' | 'flicker' | 'strobe'> &
  Partial<Pick<LightAnchor, 'shadow'>> & { position: [number, number, number]; direction: [number, number, number] };

/** Camera and story framing (GameView). */
export interface CameraPresentation {
  /** The courier rides as a passenger in a scripted vehicle (the camera widens like driving). */
  ridesAsPassenger?(world: SimWorld): boolean;
  /** A story beat the camera eases onto while the story lock holds. */
  storyBeat?(world: SimWorld): { fx: number; fz: number } | null;
  /** Camera framing by position (scale and FOV), with an optional QA override of the wide framing. */
  framing?(
    world: SimWorld,
    wide?: { scale?: number; fovDeg?: number },
  ): ((x: number, z: number) => { scale: number; fovDeg: number }) | null;
  /** Occlusion exceptions near the courier. */
  occlusion?(world: SimWorld, at: Point): LevelOcclusion | undefined;
  /** The arena whose canopy thins while the courier stands inside it. */
  canopyThinning?(world: SimWorld, at: Point): { x: number; z: number; radius: number } | undefined;
  /** The courier's seat in the closing shot. */
  closingSeat?(world: SimWorld): { x: number; z: number; y: number; yaw: number } | undefined;
  /** A cast member's staged pose in the closing shot. */
  closingPose?(world: SimWorld, e: EntitySnapshot): EntitySnapshot['transform'] | undefined;
}

/** The courier figure: seat, carried prop, enclosure, scripted dismount and crash, weapons, lights. */
export interface CourierPresentation {
  /** The courier sits in the scripted story vehicle (her seated copy keeps its foreground slice). */
  seated?(world: SimWorld): boolean;
  /** The courier carries the level's story prop in her hands (the courier model shows it). */
  carriesStoryProp?(world: SimWorld): boolean;
  /** The courier stands behind the closed fire-station shutter. */
  enclosed?(world: SimWorld): boolean;
  /** The courier climbs down from the story vehicle (x-ray her through its hull). */
  dismounting?(world: SimWorld, courier: EntitySnapshot | undefined): boolean;
  /** The courier's view is a scripted crash ending: weapons stowed; `downed`: she lies on the ground. */
  crash?(world: SimWorld): { stowed: boolean; downed: boolean } | undefined;
  /** Weapons issued by the story without a pickup (loaded and warmed at load). */
  issuedWeapons?(world: SimWorld): readonly string[];
  /** The held rifle carries a lit torch. */
  weaponTorch?(world: SimWorld): boolean;
  /** The courier wears a headlamp: whether it is on (undefined = no headlamp in this level). */
  headlamp?(world: SimWorld): boolean | undefined;
}

/** Lighting and grade. */
export interface LightingPresentation {
  /** The courier is inside the cellar (indoor grade). */
  indoor?(world: SimWorld): boolean;
  /** Story gloom target of the sunset grade (1 = none). */
  gloom?(world: SimWorld): number | undefined;
  /** Extra lights pushed into the light field (lighting preset given). */
  lights?(world: SimWorld, preset: string): readonly LevelLight[];
  /** Distant backdrop haze 0..1. */
  backdropHaze?(world: SimWorld): number;
}

/** District placements the level state poses (shared assets the shared district view animates). */
export interface DistrictPresentation {
  /** The army barrier boom (1 = open, 0 = closed). */
  barrierBoom?(world: SimWorld): number | undefined;
  /** The market doors and the rescue cutaway of the market interior. */
  doors?(world: SimWorld): { open: boolean; rescueCutaway: boolean } | undefined;
  /** The metro exit gate (int.metro-exit) is closed; undefined = the level leaves it alone. */
  exitGateClosed?(world: SimWorld): boolean | undefined;
}

/** Story bubbles, captions and speaking actors (HUD, NPC and crowd views). */
export interface StoryPresentation {
  /** The story bubble. */
  bubble?(world: SimWorld): StoryBubble | null | undefined;
  /** The story bubble already captions this speaker's bark. */
  captionsBark?(world: SimWorld, speakerId: number): boolean;
  /** A subtitle's caption text (the bus driver's live line). */
  caption?(world: SimWorld, id: string, text: string): string | undefined;
  /** The actor speaks the current in-person subtitle line (called only while a subtitle runs). */
  speaking?(world: SimWorld, id: number): boolean;
  /** The gate guard staged while the opening briefing is visible. */
  gateGuard?(world: SimWorld, id: number): boolean;
  /** A member of a scripted cast that keeps its own staging. */
  castMember?(world: SimWorld, id: number): boolean;
  /** The actor walks over to join a scripted conversation. */
  joiningConversation?(world: SimWorld, id: number): boolean;
  /** A briefing officer walks up during the narrated opening before his line. */
  approachingBriefing?(world: SimWorld, id: number): boolean;
  /** The speaker of the current line keeps its authored story clip instead of the talk loop (CivilianCrowd). */
  holdsStoryClip?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Talking speakers point (the `npc-gesture` clip) during this part of the current line and turn their gaze toward
   *  world yaw 0 by the returned blend (0..1); undefined = no pointing. */
  pointing?(world: SimWorld): number | undefined;
  /** Props a speaker steps aside from (keeps 2.2 m clear of) while talking to the courier; undefined = none. */
  clearOf?(world: SimWorld, id: number): readonly Point[] | undefined;
  /** A calm cast member who takes short steps to a nearby work spot and back. */
  workSpot?(world: SimWorld, id: number): boolean;
  /** The level's ending after its final release (a playable stretch, title, credits, thanks); undefined = none running. */
  ending?(world: SimWorld): LevelEnding | undefined;
  /** The ending's closing shot: the courier and her companion settle on the closing seat. */
  closing?(world: SimWorld): boolean;
}

/** The ending phase and its own presentation clock (ticks since the phase began). */
export interface LevelEnding {
  readonly phase: 'playable' | 'title' | 'credits' | 'thanks' | 'done';
  readonly phaseTicks: number;
}

/** A tide spreading over the level from its fronts (ticks since release, reach in metres). */
export interface LevelTide {
  readonly elapsed: number;
  readonly radius: number;
  readonly fronts: readonly Point[];
}

/** Objective guidance, markers and the retry/result cards (mission-bound members take the mission). */
export interface ObjectivePresentation {
  /** The objective line for the active step (fallback = the step text); undefined = the step text. */
  text?(mission: Mission, fallback: string): string | undefined;
  /** The courier rests at a staging point: the tracker shows no distance. */
  resting?(mission: Mission): boolean;
  /** The destination marker; undefined = the default (the anchor the mission marker names). */
  marker?(mission: Mission): MarkerPoint | null | undefined;
  /** The point the tracker measures its distance to; undefined = the marker. */
  distanceAnchor?(mission: Mission, active: { anchor: string }): MarkerPoint | null | undefined;
  /** The courier regroups with a straggler: the tracker shows no distance. */
  regroupTarget?(mission: Mission): EntitySnapshot | undefined;
  /** The world ring: its own anchor and the reached colour (undefined = the marker anchor). */
  ring?(mission: Mission): { anchor: MarkerPoint | undefined; reached: boolean } | undefined;
  /** The ring draws through walls (a destination inside a shell). */
  ringThroughWalls?(mission: Mission, anchor: MarkerPoint): boolean;
  /** The marker is done for the level (the ending runs). */
  markerDone?(mission: Mission): boolean;
  /** Failure line of the retry card. */
  failureText?(mission: Mission, failure: string): string | undefined;
  /** The result card. `campaignEnd`: the detail becomes the campaign summary and the button 'Credits' when no level follows. */
  resultCard?(mission: Mission): { title: string; detail: string; button: string; campaignEnd?: boolean } | undefined;
  /** A roadside checkpoint toast names the checkpoint. */
  checkpointToast?(world: SimWorld, id: string): string | undefined;
  /** Onboarding lessons the level completes from its own steps (pickup/interact/evade). */
  completedLessons?(world: SimWorld): readonly string[];
  /** The onboarding death card: where the courier returns to. */
  respawnPlace?(world: SimWorld): string | undefined;
  /** A console step: its finale action label and whether its ring asks for an explicit press; undefined = not a console step. */
  consoleAction?(mission: Mission, step: ObjectiveDef): { label: string; explicitPress: boolean } | undefined;
  /** Skip the credits of the epilogue. */
  skipCredits?(world: SimWorld): void;
}

/** HUD bars, cues, the minimap and interaction prompts. */
export interface HudPresentation {
  /** Level-owned mission actor and item lookups used by shared views. */
  missionActor?(world: SimWorld, role: 'trap-switch'): number | undefined;
  hasMissionItem?(world: SimWorld, role: 'companion-toy'): boolean;
  missionItemId?(world: SimWorld, role: 'companion-toy'): string | undefined;
  /** A follower alarm. */
  alarm?(world: SimWorld): AlarmCue | null | undefined;
  /** The survivor line and cue pin; undefined: the level shows none of it (and leaves the panel). */
  survivorPanel?(world: SimWorld, at: Point): SurvivorPanel | undefined;
  /** The sign-of-life ping (outside the cellar). */
  pingCue?(world: SimWorld): PingCue | undefined;
  /** Survivors found so far (layout signature of the cue). */
  survivorsFound?(world: SimWorld): number | undefined;
  /** Health card row of a named survivor. */
  survivorCard?(world: SimWorld, key: string): { readonly id: number; readonly status: string } | undefined;
  /** The boss whose own bar shows (once it can be hurt). */
  bossBar?(world: SimWorld): EntitySnapshot | null | undefined;
  /** The pursuit boss whose weak spot marker shows. */
  pursuitBoss?(world: SimWorld): EntitySnapshot | null | undefined;
  /** Boss bars stay hidden (the boss cannot be hurt yet). */
  bossBarsLocked?(world: SimWorld): boolean;
  /** Allies that use the follower bars. */
  allyBarIds?(world: SimWorld): readonly number[] | undefined;
  /** The escape vehicle whose armour shows before boarding. */
  escapeVehicle?(world: SimWorld): EntitySnapshot | undefined;
  /** The courier drives the story vehicle in a phase where E only climbs out of an open hatch. */
  drivingHold?(world: SimWorld, carId: number | null): boolean;
  /** The arena zone in progress: the minimap outlines it and shows only its threats. */
  arenaZone?(world: SimWorld): { x0: number; z0: number; x1: number; z1: number } | undefined;
  /** Threat pins show only inside the arena zone. */
  threatPinsInArena?(world: SimWorld): boolean;
  /** Gate ids the minimap and prompts treat as roadblocks. */
  roadblockGates?(world: SimWorld): readonly number[];
  /** A vehicle telegraphs a ram the HUD warns about. */
  vehicleRamWarning?(world: SimWorld, vehicleId: number): boolean;
  /** A service gate the courier closes: closed, where she stands to close it and its status line (asked while current). */
  serviceGate?(world: SimWorld, id: number): { closed: boolean; stand: Point; progress: number; status(): string | undefined } | undefined;
  /** The entity draws as a crate stack (convoy cargo). */
  drawsAsCrates?(world: SimWorld, id: number): boolean;
}

/** Story vehicles (VehicleView, EntityAssets). */
export interface VehiclePresentation {
  /** The scripted story truck: its crew ride outside the vehicle roster; `seated`: the courier rides in it. */
  storyVehicle?(world: SimWorld): { id: number; crewIds: readonly number[]; seated: boolean } | undefined;
  /** The mission's escape vehicle (prewarmed with its passengers). */
  escapeId?(world: SimWorld): number | undefined;
  /** The vehicle whose wreck variant is loaded before driving. */
  crashId?(world: SimWorld): number | undefined;
  /** Whether the driver's door of this vehicle can be used (false while the escape is not ready). */
  driverDoorOpen?(world: SimWorld, carId: number): boolean;
  /** Story actors seated in a scripted coach (`prewarm`: everyone who may board); undefined: not a story coach. */
  coachRoster?(world: SimWorld, coachId: number, prewarm: boolean): readonly number[] | undefined;
  /** The scripted (non-drivable) vehicle the courier is seated in. */
  seatVehicle?(world: SimWorld): number | undefined;
  /** Assets of set-piece vehicles that enter later (their models and reveal materials are prepared at load). */
  futureAssets?(world: SimWorld): readonly string[];
}

/** A spreading tide and the closing pull-out (corpses, mist). */
export interface EffectsPresentation {
  /** The cure front is spreading over the level (corpses stay off the cured ground). */
  tideSpreading?(world: SimWorld): boolean;
  /** The spreading tide itself (mist, vent audio); undefined = none. */
  tide?(world: SimWorld): LevelTide | undefined;
}

/** Ambience and radios (AudioService). */
export interface AudioPresentation {
  /** The convoy bus radio: playing, the courier seated in the bus, and the bus entity. */
  vehicleRadio?(world: SimWorld): { on: boolean; seated: boolean; busId: number | undefined } | undefined;
  /** The tick the cellar door was barred (the battle pulse counts from it). */
  siegeSince?(world: SimWorld): number | undefined;
  /** Underground: no ambient one-shots; `shelterRadio`: the shelter's radio murmurs. */
  underground?(world: SimWorld): { shelterRadio: boolean } | undefined;
  /** A calm ambience bed around the courier. */
  calmBed?(world: SimWorld): { cue: string; gain: number } | undefined;
}

/** What shared views may ask about the loaded level, by concept. Every member is optional and takes the world (or the
 * mission); a level supplies only what it presents. */
export interface LevelPresentation {
  /** Static switches (LevelViewConfig, merged over the defaults). */
  readonly config?: LevelViewSettings;
  readonly camera?: CameraPresentation;
  readonly courier?: CourierPresentation;
  readonly lighting?: LightingPresentation;
  readonly district?: DistrictPresentation;
  readonly story?: StoryPresentation;
  readonly objective?: ObjectivePresentation;
  readonly hud?: HudPresentation;
  readonly vehicle?: VehiclePresentation;
  readonly effects?: EffectsPresentation;
  readonly audio?: AudioPresentation;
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
