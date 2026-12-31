import { tickFields } from '../../core/ticks';
import type { Tier } from '../../content/districts/types';
import type { TimeOfDay } from '../../data/timeOfDay';
import type { EntitySnapshot } from '../world/types';
import { type SandboxMissionId } from '../../core/ids';
export { sandboxMissionId, type SandboxMissionId } from '../../core/ids';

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
  optional?: boolean;
  /** An optional interaction that still wears its ground ring (a pickup the level points out). */
  ring?: boolean;
  /** False for objectives without a destination (combat, waiting, free exploration). Keeps their HUD text. */
  waypoint?: boolean;
  onStart?: ScriptAction[];
  onComplete?: ScriptAction[];
  onFail?: ScriptAction[];
}
export type FailReason = 'timeout' | 'escort-died' | 'escort-lost' | 'target-destroyed' | 'player-died';
interface CinematicDef {
  seconds: number;
  caption: string;
  position: [number, number, number];
  target: [number, number, number];
  /** Keep the authored angle but frame the courier wherever she stopped (story.ts). */
  followsCourier?: boolean;
  /** Applied once at the end, identically for a skip or full playback. */
  actions: ScriptAction[];
}
export type SandboxId = SandboxMissionId;
export type AnyMissionDef = MissionDef<import('../level/level').LevelId | SandboxMissionId>;
export interface MissionDef<Id extends string = import('../level/level').LevelId> {
  id: Id;
  briefing: string;
  anchors: Record<string, Anchor>;
  gates: Record<string, { anchor: string; open: boolean; insideAnchor?: string; blockerId?: number; closeClearance?: boolean }>;
  items: string[];
  states: string[];
  counters: string[];
  checkpoints: string[];
  cinematics?: Record<string, CinematicDef>;
  steps: ObjectiveDef[];
  finish: string[];
  onStart: ScriptAction[];
  onComplete: ScriptAction[];
  /** Route/story weapons she must carry once `by` completes (or once she is past `pastX`); see guaranteedWeapons.ts. */
  guaranteedWeapons?: GuaranteedWeapon[];
}
/** A weapon the level's design hands the courier by a step (PO 2026-12-17: "a guarantee that I get everything"). */
export interface GuaranteedWeapon {
  action: string;
  /** Step id: once it is completed (with `at: 'start'`: once it has started) she carries the weapon. */
  by: string;
  at?: 'start';
  /** Route finds: past this x (the route runs east) she has walked by it and it is handed over. */
  pastX?: number;
  /** Dialogue id of the radio/HUD line shown when the weapon is handed over instead of picked up. */
  line?: string;
}
export interface MissionResult {
  time: number;
  kills: number;
  knockdowns: number;
  damage: number;
  deaths: number;
  rescued: number;
  optionalObjectives: string[];
}
export const missionStatKeys = ['time', 'kills', 'knockdowns', 'damage', 'deaths', 'rescued'] as const;
export type MissionStatKey = (typeof missionStatKeys)[number];
export function missionStats(result: MissionResult): Pick<MissionResult, MissionStatKey> {
  return {
    time: result.time,
    kills: result.kills,
    knockdowns: result.knockdowns,
    damage: result.damage,
    deaths: result.deaths,
    rescued: result.rescued,
  };
}
/** Additional values shown on a level's result card; shared result concepts and level-owned extensions. */
export interface LevelResults {
  /** Shared campaign hand-over concept: actors who escaped the level, independent of which level produced them. */
  escapedSurvivors?: EntitySnapshot[];
}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MissionResult extends LevelResults {}
export interface StepState {
  status: 'pending' | 'active' | 'completed' | 'cancelled';
  started: number;
  /** While active: counts of the `type:actor` events that the graph's event triggers name. */
  events: Record<string, number>;
  interaction: number;
}
/** Per-level mission state, declared by each level package (src/levels/LN/state.ts) through module augmentation. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelStates {}
export interface MissionState extends LevelStates {
  id: AnyMissionDef['id'];
  phase: 'briefing' | 'playing' | 'cinematic' | 'retry' | 'result' | 'progression';
  volumes: boolean[];
  completedObjectives: string[];
  steps: Record<string, StepState>;
  /** Named level entities (registered by level controllers; `event` triggers and signals can filter by these names). */
  actors: Record<string, number>;
  items: string[];
  states: Record<string, boolean>;
  counters: Record<string, number>;
  gates: Record<string, boolean>;
  /** Runtime locations override authored anchors and are included in checkpoint snapshots. */
  runtimeAnchors?: Record<string, Anchor>;
  /** Tick until which the world keeps running after the final objective because action is ongoing (PO 2026-10-13); the HUD may show the completion banner. */
  runOutUntil?: number;
  marker: string | null;
  checkpoint: string | null;
  tier: Tier | null;
  /** Lighting override a level sets at runtime (L6 night). */
  timeOfDay: TimeOfDay | null;
  subtitle: { id: string; text: string; until: number } | null;
  /** `seconds`: how long the presentation plays this one, instead of the authored length (`paceCinematic`). */
  cinematic: { id: string; elapsed: number; resume: 'playing' | 'retry'; seconds?: number } | null;
  failure: FailReason | null;
  stats: MissionResult;
  result: MissionResult | null;
}
/** Mission-level tick fields; a level's own state (`l1`...) is named by its controller's `stateTicks`. */
export const missionStateTicks = tickFields<MissionState>({
  steps: { values: { obj: { started: 'tick' } } },
  subtitle: { obj: { until: 'tick' } },
  runOutUntil: 'tick',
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
