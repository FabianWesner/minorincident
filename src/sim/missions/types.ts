import { tickFields } from '../../core/ticks';
import type { Tier } from '../../content/districts/types';
import type { TimeOfDay } from '../../data/timeOfDay';
import type { EntitySnapshot } from '../world/types';

export const objectiveTypes = ['reach', 'interact', 'collect', 'custom'] as const;
export type ObjectiveType = (typeof objectiveTypes)[number];
/** `y`: visible floor height for markers when the spot is raised (e.g. the Fire Station 3 bay floor); default street level. */
export interface Anchor {
  x: number;
  z: number;
  radius: number;
  y?: number;
  yaw?: number;
}
/** Triggers use fixed sim ticks. IDs reference the definition, never renderer objects. */
export type Trigger =
  | { kind: 'start' }
  | { kind: 'objectives'; ids: string[]; mode: 'all' | 'any' }
  | { kind: 'volume'; anchor: string; edge: 'inside' | 'enter' | 'exit' }
  | { kind: 'interact'; anchor: string; seconds: number }
  | { kind: 'state'; key: string; equals: boolean }
  | { kind: 'count'; key: string; atLeast: number }
  /** `actor`: a named entity in `state.actors` (a level registers it); without it any source counts. */
  | { kind: 'event'; type: string; actor?: string; count: number }
  | { kind: 'all'; triggers: Trigger[] };
export type ScriptAction =
  | { kind: 'arsenal'; add: string[]; remove: string[] }
  | { kind: 'gate'; id: string; open: boolean }
  | { kind: 'radio'; id: string }
  | { kind: 'cinematic'; id: string }
  | { kind: 'grant'; item: string }
  | { kind: 'checkpoint'; id: string }
  | { kind: 'marker'; anchor: string }
  | { kind: 'state'; key: string; value: boolean };
export interface ObjectiveDef {
  id: string;
  type: ObjectiveType;
  text: string;
  anchor: string;
  start: Extract<Trigger, { kind: 'start' | 'objectives' | 'state' }>;
  complete: Trigger;
  fail: { trigger: Trigger; reason: FailReason }[];
  timer?: number;
  optional?: boolean;
  /** An optional interaction that still wears its ground ring (a pickup the level points out). */
  ring?: boolean;
  /** False for objectives without a destination (combat, waiting, free exploration). Keeps their HUD text. */
  waypoint?: boolean;
  /** Alternative paths share a choice ID; completing one cancels its siblings. */
  choice?: string;
  onStart?: ScriptAction[];
  onComplete?: ScriptAction[];
  onFail?: ScriptAction[];
}
export type FailReason = 'timeout' | 'escort-died' | 'target-destroyed' | 'player-died';
interface CinematicDef {
  seconds: number;
  caption: string;
  position: [number, number, number];
  target: [number, number, number];
  /** Applied once at the end, identically for a skip or full playback. */
  actions: ScriptAction[];
}
export interface MissionDef {
  id: string;
  briefing: string;
  anchors: Record<string, Anchor>;
  gates: Record<string, { anchor: string; open: boolean }>;
  items: string[];
  states: string[];
  counters: string[];
  checkpoints: string[];
  cinematics?: Record<string, CinematicDef>;
  steps: ObjectiveDef[];
  finish: string[];
  onStart: ScriptAction[];
  onComplete: ScriptAction[];
}
export interface MissionResult {
  time: number;
  kills: number;
  knockdowns: number;
  damage: number;
  deaths: number;
  rescued: number;
  optionalObjectives: string[];
  /** Result screen: the job is done, and the outbreak is not contained. */
  delivered?: boolean;
  infected?: number;
  turned?: number;
  escaped?: number;
  /** The survivors that reached the station alive (keys of `l5Survivors`), carried into the next level. */
  survivors?: string[];
  survivorsIn?: number;
  /** Members of the starting level roster who died or turned before the exit. */
  survivorsLost?: number;
  escapedSurvivors?: EntitySnapshot[];
  /** Protected companion carried separately from the rescued human roster. */
  companion?: EntitySnapshot;
  stationOccupants?: EntitySnapshot[];
  rescuedSurvivors?: EntitySnapshot[];
}
export interface StepState {
  status: 'pending' | 'active' | 'completed' | 'cancelled';
  started: number;
  kills: number[];
  events: Record<string, number>;
  interaction: number;
}
/** Authoritative cure distance is metres; elapsed is fixed ticks, independent of render quality. */
export interface CureFrontState {
  releasedAt: number;
  elapsed: number;
  radius: number;
  fronts: { x: number; z: number; distance: number }[];
  affectedIds: number[];
}
/** Per-level mission state, declared by each level package (src/levels/LN/state.ts) through module augmentation. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelStates {}
export interface MissionState extends LevelStates {
  cureFront?: CureFrontState;
  /** Release-relative presentation clock and once-only cast ledger, saved with the mission/chunks. */
  epilogue?: {
    phase: 'playable' | 'title' | 'credits' | 'thanks' | 'done';
    phaseTicks: number;
    survivors: number[];
    approaching: number[];
    groupsAuthored: boolean;
  };
  id: string;
  phase: 'briefing' | 'playing' | 'cinematic' | 'retry' | 'result' | 'progression';
  /** Always null and [] (the global deadline and scripted bosses are gone); kept so the state hash stays identical until the next re-baseline. */
  deadlineTicks: null;
  volumes: boolean[];
  killedBosses: string[];
  completedObjectives: string[];
  steps: Record<string, StepState>;
  /** Named level entities (registered by level controllers; `event` triggers and signals can filter by these names). */
  actors: Record<string, number>;
  items: string[];
  states: Record<string, boolean>;
  counters: Record<string, number>;
  gates: Record<string, boolean>;
  /** Tick until which the world keeps running after the final objective because action is ongoing (PO 2026-10-13); the HUD may show the completion banner. */
  runOutUntil?: number;
  marker: string | null;
  checkpoint: string | null;
  tier: Tier | null;
  /** Lighting override a level sets at runtime (L6 night). */
  timeOfDay: TimeOfDay | null;
  subtitle: { id: string; text: string; until: number } | null;
  cinematic: { id: string; elapsed: number; resume: 'playing' | 'retry' } | null;
  failure: FailReason | null;
  stats: MissionResult;
  result: MissionResult | null;
}
/**
 * Mission-level tick fields (level states `l1`... carry their own descriptors). `Mission.restore` shifts the
 * `started` of active steps only; `subtitle` and `runOutUntil` are not shifted today (flip F7).
 */
export const missionStateTicks = tickFields<MissionState>({
  steps: { values: { obj: { started: 'manual' } } },
  subtitle: { obj: { until: 'skip' } },
  runOutUntil: 'skip',
});
export interface MissionCheckpoint {
  tick: number;
  state: MissionState;
  entities: EntitySnapshot[];
  fieldFire?: import('../interact/FieldFire').FieldCell[];
  vegetationFire?: import('../interact/VegetationFire').BurningObject[];
  /** Weapon entitlement and rack transaction captured with entities, never historical unlocks. */
  arsenal?: Pick<import('../progression/Campaign').CampaignSave, 'ownedActions' | 'racks'>;
  /** Agent spawn ordinals: a retry hands out the same agent keys (and per-entity RNG streams) as the first attempt. */
  agentKeys?: import('../world/AgentKeys').AgentOrdinals;
  /** Monotonic combat identity: a resumed rocket must not reuse an ID in the Mega's hit ledger. */
  combatSequence?: number;
  /** Snapshots of the optional toy systems (bicycle, yard gates, dumpsters, outbreak overlay). */
  seams?: Record<string, unknown>;
}
