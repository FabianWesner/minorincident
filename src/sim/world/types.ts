import { npcRouteMemoryTicks } from '../steering/memory';
import type { SurvivorState } from '../../data/survivor';
import { tickFields } from '../../core/ticks';
import { infectedSpecialTicks, infectedTimerTicks } from '../ai/types';
import {
  civilianTicks,
  companionTicks,
  escortTicks,
  civilianSleepTicks,
  civilianTransferTicks,
  companionTransferTicks,
  trafficTicks,
} from '../npc/types';
import { infectionTicks } from '../outbreak/types';
import type { InputFrame, Scheme } from '../../input/InputFrame';
export { emptyInput, type InputFrame } from '../../input/InputFrame';
export interface Transform {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** Plain components only; physics handles and render objects are never serialized. */
export interface EntitySnapshot {
  /** A placement-owned destruction model owns HP/parts; the existing prop body still owns motion. */
  environmentObject?: string;
  /** Player attribution retained by secondary hazards and chain explosions. */
  playerDamageSource?: boolean;
  id: number;
  /** Stable per-system identity (spawn key, per-entity RNG state, look) assigned by the owning system (AgentKeys). */
  agent?: import('../../core/agent').AgentIdentity;
  /** Unsafe admission retains its identity and slot until a radius-aware placement succeeds. */
  pendingAdmission?: Transform & {
    writer: string;
    hidden?: boolean;
    range?: number;
    navigation?: boolean;
    colliderEnabled?: boolean;
    graceTicks?: number;
  };
  /** Persistent death pose: no brain or collision obstacle; only explicit
   * throws and cosmetic blast flights move its retained transform. */
  corpse?: boolean;
  /** Vehicle run-over: permanent flat ground pose, retained with the corpse entity. */
  squashed?: boolean;
  /** Fire death animation start; the retained corpse settles into a permanent ash heap. */
  ashDeath?: { at: number; x?: number; y?: number; z?: number; yaw?: number };
  /** A retained death pose in flight; the crowd view follows its actual transform. */
  corpseThrown?: boolean;
  /** Cosmetic fixed-step blast flight; no collider, brain, or contact damage.
   * Relative delay and velocity survive checkpoints without tick rebasing. */
  corpseBlast?: { delay: number; x: number; y: number; z: number };
  /** Remaining shotgun displacement, swept in equal fixed steps; relative ticks survive snapshots. */
  knockbackSlide?: { x: number; z: number; ticks: number };
  droppedProp?: import('../npc/types').CivilianProp;
  /** Actual fixed-step motion, including collision/avoidance, for NPC locomotion clips. */
  locomotion?: import('../locomotion/MotionResponse').MotionResponse;
  motion?: { velocity: { x: number; z: number }; speed: number; moving: boolean; distance: number };
  civilian?: import('../npc/types').Civilian;
  companion?: import('../npc/types').Companion;
  /** Route memory of NPC steering (`steering/memory.ts`). */
  steering?: import('../steering/memory').NpcRouteMemory;
  escort?: import('../npc/types').Escort;
  traffic?: import('../npc/types').Traffic;
  infected?: import('../ai/types').InfectedState;
  barricade?: import('../interact/Barricades').BarricadeState;
  interactable?: import('../interact/Interactables').Interactable;
  inventory?: string[];
  hazard?: import('../interact/Hazards').Hazard;
  /** E25 anchor state: plain, fixed-tick, captured with the existing entity checkpoints. */
  light?: import('../lighting/LightPower').LampState;
  destructible?: import('../interact/Hazards').Destructible;
  /** E07 consumes this temporary noise target in preference to the player. */
  /** A newborn is rendered in its collapse/rise pose and cannot act until this timer ends. */
  infectionRise?: { started: number; until: number };
  /** Identity of a pedestrian, kept through infection (same model, tint, accessories; section 5.7). */
  appearance?: import('../outbreak/appearance').Appearance;
  /** Transformation of a bitten pedestrian (0 to 1); removed when the same entity rises infected. */
  infection?: import('../outbreak/types').InfectionState;
  noiseTarget?: { id: number; until: number };
  pickup?:
    | import('../interact/Pickups').Pickup
    | {
        actionId: string;
        armed: boolean;
        /** Existing street firearms belong to the group, not the courier loadout. */ survivorOnly?: boolean;
        dropped?: boolean;
        /** Authored shelf top in world metres; absent means the drawn ground. */ surfaceY?: number;
        retain?: boolean;
        interactTicks?: number;
        /** Collection range for route-critical story finds. */ reachM?: number;
        progress?: number;
      };
  speedBuff?: { multiplier: number; until: number };
  hidden?: boolean;
  /** Scripted walk out of a house door (HouseEmergence): body separation leaves the body (position and height) alone. */
  emerging?: boolean;
  /** Infected currently clinging to this vehicle entity. */
  attachedTo?: number;
  /** Scripted story actor (depot clerk): contact admission ignores this one body (the locked courier) while the beat runs. */
  contactExempt?: number;
  /** Scripted story actor walking a building door route: the straight lane in front of the door (door plane `x/z`,
   * outward `ox/oz`, half width, outward length) where door seals/porch colliders neither hide nor push him. */
  doorLane?: { x: number; z: number; ox: number; oz: number; half: number; start?: number; end: number };
  /** Retaliation HP cost for vehicle ramming; supplied by infected definitions. */
  ramDamage?: number;
  vehicle?: import('../vehicles/Vehicles').VehicleState;
  /** The courier bicycle (entity) and the id of the bicycle the player is riding (player entity). */
  bicycle?: import('../vehicles/Bicycle').BicycleState;
  riding?: number;
  /** Survivor inside or crossing a transport doorway; independent of infected clingers. */
  passengerOf?: number;
  /** Interactive toys (dumpster, car alarm, car wash); gates use `interactable`. */
  toy?: import('../interact/Toys').ToyState;
  survivor?: SurvivorState;
  weapons?: import('../combat/Loadout').LoadoutState;
  combat?: {
    radius: number;
    armor: number;
    shield: boolean;
    staggerUntil: number;
    attacking: boolean;
    damageMultiplier: number;
    statuses: import('../combat/Status').StatusState[];
    /** Riot shield: fixed-step frontal-fire strain and its 1.5 s open window. */
    shieldStress?: number;
    shieldBrokenAt?: number;
    shieldBrokenUntil?: number;
    /** Scale of the damage taken from anyone but the courier (Alphas against the army); absent = 1. */
    allyResist?: number;
    /** Authored reaction intent and swept knockback endpoints; presentation only. */
    reaction?: {
      index: number;
      started: number;
      until: number;
      direction: { x: number; z: number };
      from: { x: number; z: number };
      to: { x: number; z: number };
      heavy: boolean;
      groundDeath?: boolean;
    };
  };
  /** Reactive fixture hearing; E07 brains consume the same noise contract. */
  hearing?: { mode: 'idle' | 'investigate' | 'lured'; target: { x: number; z: number }; lureUntil: number };
  kind: string;
  archetype: string;
  transform: Transform;
  health: { current: number; max: number };
  faction: string;
}
/** Presentation events contain only plain authored geometry; views never write back. */
export type TelegraphKind = 'lunge' | 'charge' | 'splash' | 'bloated';
export type EffectKind =
  | 'explosion'
  | 'fire'
  | 'smoke'
  | 'smoke-column'
  | 'toxic'
  | 'electric'
  | 'screamer'
  | 'objective'
  | 'pickup'
  | 'ash'
  | 'vehicle-smoke'
  | 'vehicle-fire';
export type GameEvent =
  | import('../lighting/LightPower').LightPowerEvent
  | import('../weather/WeatherSystem').WeatherEvent
  | import('../interact/Barricades').BarricadeEvent
  | import('../npc/types').NpcEvent
  | { tick: number; type: 'level.started'; id: string }
  | import('../../data/audioEvents').AudioSystemEvent
  | { tick: number; type: 'civilian.grabbed'; sourceId: number; targetId: number; variant: string; rescueUntil: number }
  | { tick: number; type: 'infected.prop-thrown'; sourceId: number; propId: number; attackId: number }
  | { tick: number; type: 'mega.move-impact'; sourceId: number; position: { x: number; z: number; y?: number } }
  | {
      tick: number;
      type: 'telegraph';
      sourceId: number;
      attackId: number;
      special: string;
      duration: number;
      move?: import('../../data/infected').InfectedSpecialMove;
      startTick?: number;
      activeTick?: number;
      cooldownExpiry?: number;
      target?: import('../ai/types').InfectedSpecialAttack['target'];
      area?: import('../ai/types').InfectedSpecialAttack['area'];
    }
  | {
      tick: number;
      type: 'infected.roar-buff';
      sourceId: number;
      targetId: number;
      attackId: number;
      stage: 'active' | 'expiry';
      until: number;
    }
  | {
      tick: number;
      type: 'infected.special';
      sourceId: number;
      move: import('../../data/infected').InfectedSpecialMove;
      attackId: number;
      stage: 'active' | 'recovery' | 'expiry' | 'cancelled';
    }
  | { tick: number; type: 'infected.attack'; sourceId: number; attackId: number; targetId: number; special: string; amount: number }
  | {
      tick: number;
      type: 'infected.revived' | 'infected.leg-lost' | 'infected.groan' | 'infected.recovered';
      sourceId: number;
      targetId: number;
    }
  | import('../missions/events').MissionEvent
  | import('../outbreak/types').OutbreakEvent
  | { tick: number; type: 'world.blocker.changed'; id: number; blocked: boolean; wall: import('../combat/HitQuery').CoverWall }
  | { tick: number; type: 'pickup.collected'; id: number; kind: import('../interact/Pickups').PickupKind; item: string | null }
  | { tick: number; type: 'hazard.armed'; id: number; fuseAt: number }
  | { tick: number; type: 'hazard.exploded'; id: number; position: { x: number; y: number; z: number }; radius: number }
  | { tick: number; type: 'hazard.leaked'; id: number }
  /** E27: every blast (hazard, throwable, car, scripted stage). `fx` names the BlastFxPreset. */
  | {
      tick: number;
      type: 'explosion';
      defId: string;
      cls: import('../../data/explosions').BlastClass;
      fx: string;
      sourceId: number;
      position: { x: number; y: number; z: number };
      radius: number;
    }
  /** E27 bullet time: the presentation clock runs at `scale` for `seconds` (render) when the setting is on. */
  | { tick: number; type: 'explosion.slowmo'; defId: string; scale: number; seconds: number }
  | { tick: number; type: 'ai.lostTarget'; sourceId: number; targetId: number; cause: 'smoke' }
  | { tick: number; type: 'hazard.electrified' | 'prop.ignited'; id: number; until: number }
  | { tick: number; type: 'prop.broken'; id: number; pieces: number }
  | { tick: number; type: 'interact.completed'; id: number; kind: import('../interact/Interactables').DeviceKind; cycle: number }
  | { tick: number; type: 'interact.interrupted'; id: number; progress: number }
  /** E31 IDs are monotonically allocated per vehicle, shared across contacts and attacks. */
  | {
      tick: number;
      type: 'vehicle.durability-hit';
      sourceId: number;
      targetId: number;
      source: 'contact' | 'attack' | 'obstacle';
      contactId: number | null;
      attackId: number | null;
      before: number;
      after: number;
    }
  | { tick: number; type: 'vehicle.infected-hit'; sourceId: number; targetId: number; position: Transform; runOver: boolean }
  /** Floor policy: one event per cumulative damage stage (1 = 75%, 2 = 50%, 3 = 25%, 4 = 0%), never replayed on load. */
  | { tick: number; type: 'vehicle.damage-stage'; sourceId: number; stage: number }
  | { tick: number; type: 'vehicle.attack-windup'; sourceId: number; targetId: number; attackId: number; hitAt: number }
  | { tick: number; type: 'vehicle.obstacle-broken'; targetId: number }
  | {
      tick: number;
      type: 'vehicle.entered' | 'vehicle.exited' | 'vehicle.grabbed' | 'vehicle.shaken';
      sourceId: number;
      targetId: number;
      /** E20: absent = driver (E09); the fire truck seats the player as a passenger. */ role?: 'driver' | 'passenger';
    }
  | { tick: number; type: 'vehicle.smoking' | 'vehicle.burning' | 'vehicle.exploded' | 'vehicle.recovering'; sourceId: number }
  | { tick: number; type: 'mounted-gun.mounted'; sourceId: number; heat: number }
  | { tick: number; type: 'mounted-gun.dismounted'; sourceId: number; heat: number; rocket: boolean }
  | {
      tick: number;
      type: 'noise';
      sourceId: number;
      actionId: string;
      position: { x: number; y: number; z: number };
      radius: number;
      loudness: number;
      kind: string;
      duration?: number;
    }
  | { tick: number; type: 'entity.spawned'; id: number }
  /** E09 → E15 feedback only: no vehicle control/physics in the view. Blood is level-local 0..1. */
  | {
      tick: number;
      type: 'vehicle.feedback';
      id: number;
      position: { x: number; z: number };
      yaw: number;
      healthFraction: number;
      blood: number;
      floor?: boolean;
    }
  | {
      tick: number;
      type: 'telegraph';
      sourceId?: never;
      attackId: number;
      kind: TelegraphKind;
      position: { x: number; z: number };
      radius: number;
      angle: number;
    }
  | { tick: number; type: 'attack.resolved'; attackId: number }
  | { tick: number; type: 'vfx.effect'; kind: EffectKind; position: { x: number; z: number; y?: number }; radius: number }
  | { tick: number; type: 'ai.alerted'; sourceId: number; targetId: number; cause: 'noise' | 'sight' | 'hearing'; position: Transform }
  | {
      tick: number;
      type: 'combat.effect';
      sourceId: number;
      actionId: string;
      kind: import('../../data/actions/schema').ActionEffect['kind'];
      position: { x: number; y: number; z: number };
      radius: number;
      expires: number;
    }
  | {
      tick: number;
      type: 'pickup.collected';
      sourceId: number;
      pickupId: number;
      side: import('../../data/actions/schema').Side;
      actionId: string;
      replaced: string | null;
    }
  | {
      tick: number;
      type: 'combat.attack';
      attackId: number;
      actionId: string;
      combo?: number;
      sourceId: number;
      side: import('../../data/actions/schema').Side;
      position: Transform;
      direction: { x: number; y?: number; z: number };
      style?: 'roundhouse';
    }
  | {
      tick: number;
      type: 'combat.hit' | 'combat.kill';
      attackId: number;
      actionId: string;
      sourceId: number;
      targetId: number;
      position: Transform;
      amount: number;
      direction?: { x: number; z: number };
      knockback?: number;
      cause?: 'vehicle' | 'prop';
      damageType?: import('../combat/Damage').DamageEvent['type'];
      blocked?: boolean;
      shieldGlance?: boolean;
      shieldBreak?: boolean;
      /** combat.kill of an infected that only went down (PO "Infected recover"): it gets up at this tick. */ downed?: number;
    }
  | { tick: number; type: 'combat.hit-stop'; sourceId: number; durationMs: number }
  | { tick: number; type: 'loadout.switched'; sourceId: number; side: import('../../data/actions/schema').Side; actionId: string }
  | { tick: number; type: 'combat.empty'; sourceId: number; actionId: string; position: Transform; reason?: 'too-close' }
  | { tick: number; type: 'combat.landed'; sourceId: number; attackId: number; position: { x: number; y: number; z: number } }
  | {
      tick: number;
      type: 'combat.exploded';
      sourceId: number;
      attackId: number;
      actionId?: string;
      position: { x: number; y: number; z: number };
      radius: number;
    }
  | { tick: number; type: 'player.died' | 'player.respawned'; id: number }
  | { tick: number; type: 'player.damaged'; id: number; amount: number }
  | { tick: number; type: 'sim.tick' }
  | { tick: number; type: 'scenario.loaded'; name: string; seed: number }
  | { tick: number; type: 'scenario.unloaded'; name: string };
/** getState() keys a level package adds (each package augments this interface with its own optional keys). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelStateSnapshots {}
export interface GameStateSnapshot extends LevelStateSnapshots {
  collision?: ReturnType<import('./SolidRegistry').SolidRegistry['snapshot']>;
  chunks?: import('./ChunkResidency').ChunkSnapshot;
  chunkResidency?: ReturnType<import('./ChunkResidency').ChunkResidency['stats']>;
  weather: ReturnType<import('../weather/WeatherSystem').WeatherSystem['snapshot']> | null;
  tick: number;
  ai?: ReturnType<import('../ai/infected/InfectedSystem').InfectedSystem['snapshot']>;
  interactions?: {
    activeId: number | null;
    debris: ReturnType<import('../../physics/DebrisPool').DebrisPool['snapshot']>;
    hazards: ReturnType<import('../interact/Hazards').Hazards['snapshot']> | null;
  };
  controls?: NonNullable<ReturnType<import('../entities/ControlIntent').ControlIntent['snapshot']>>;
  combat?: ReturnType<import('../combat/Combat').Combat['snapshot']>;
  /** Displaced pushable props (PO #15), placement order. */
  props?: import('../interact/PropSystem').PropSnapshot;
  destruction?: ReturnType<import('../destruction/Destruction').Destruction['snapshot']>;
  input: { scheme: Scheme; frame: InputFrame };
  seed: number;
  scenario: string | null;
  player: EntitySnapshot | null;
  entities: EntitySnapshot[];
  mission: import('../missions/types').MissionState | { completedObjectives: string[] } | null;
  progression: { pickups: string[]; campaign?: import('../progression/Campaign').CampaignSave; powerScore?: number } | null;
  rng: { stream: string; state: number; cursor: number }[];
  perf: { entities: number; bodies: number; colliders: number; listeners: number };
}
export interface EntityFilter {
  kind?: string;
  archetype?: string;
  detectable?: boolean;
  within?: { x: number; z: number; r: number };
}

// --- Checkpoint tick descriptors (src/core/ticks.ts). Several restore paths still shift different subsets; each
// --- keeps its own descriptor until flip F7 applies one rule. `skip` = a tick field that path does not shift today.
type Combat = NonNullable<EntitySnapshot['combat']>;
type VehicleState = import('../vehicles/Vehicles').VehicleState;
type SideState = import('../combat/Loadout').LoadoutState['LEFT'];
type ActionSlot = SideState['rack'][number];

/** Mission retry: status effects and stagger (not the player's, whose vitals reset). */
export const combatRetryTicks = tickFields<Combat>({
  staggerUntil: 'truthy',
  statuses: { each: { obj: { expires: 'always', nextDot: 'always' } } },
  reaction: { obj: { started: 'skip', until: 'skip' } },
  shieldBrokenAt: 'skip',
  shieldBrokenUntil: 'skip',
});
/** Chunk wake-up: `combatRetryTicks` plus the hit-reaction window. */
export const combatSleepTicks = tickFields<Combat>({
  reaction: { obj: { started: 'always', until: 'always' } },
  staggerUntil: 'truthy',
  statuses: { each: { obj: { expires: 'always', nextDot: 'always' } } },
});
export const infectionRiseTicks = tickFields<NonNullable<EntitySnapshot['infectionRise']>>({ started: 'always', until: 'always' });
/** Mission retry and the L9 crash handover. */
export const lightTicks = tickFields<NonNullable<EntitySnapshot['light']>>({ startedAt: 'gte0' });
/** Mission retry and the L9 crash handover. */
export const vehicleRetryTicks = tickFields<VehicleState>({ explodeAt: 'nonNull', recoveringUntil: 'truthy' });
const passengerTicks = { each: { obj: { started: 'always', pauseUntil: 'always', story: { obj: { start: 'always' } } } } } as const;
/** `Vehicles.rebuild` (every checkpoint restore; `delta` 0 on a plain rebuild). */
export const vehicleRebuildTicks = tickFields<VehicleState>({
  apcContacts: {
    obj: {
      infected: { values: { obj: { separatedAt: 'nonNull', windupAt: 'nonNull', cooldownUntil: 'truthy' } } },
      obstacles: { values: { obj: { separatedAt: 'nonNull' } } },
    },
  },
  apcBoarders: { values: { obj: { startedAt: 'always', nextHit: 'always' } } },
  ramImpactUntil: 'truthy',
  nextBoardAt: 'truthy',
  passengers: passengerTicks,
  explodeAt: 'skip',
  recoveringUntil: 'skip',
  impactStallUntil: 'skip',
});
/** A transport carried to the next level (`Vehicles.restoreTransfer`). */
export const vehicleTransferTicks = tickFields<VehicleState>({
  passengers: passengerTicks,
  explodeAt: 'nonNull',
  recoveringUntil: 'truthy',
});
const slotTicks = tickFields<ActionSlot>({ nextCharge: 'truthy', reloadUntil: 'truthy', readyAt: 'truthy', lastFuelUse: 'skip' });
/** Mission retry of the player's racks, including the unarmed slot. */
export const loadoutSideTicks = tickFields<SideState>({
  swapUntil: 'truthy',
  rack: { each: { obj: slotTicks } },
  unarmed: { obj: slotTicks },
});
/** Transport handover of the player's racks (no unarmed slot). */
export const loadoutSideTransferTicks = tickFields<SideState>({ swapUntil: 'truthy', rack: { each: { obj: slotTicks } } });

/** Mission retry, every restored entity. */
export const retryEntityTicks = tickFields<EntitySnapshot>({ light: { obj: lightTicks }, vehicle: { obj: vehicleRetryTicks } });
/** `Npcs.restore`, per entity (the infected special timers and `recoverAt`/`deadAt` follow by hand). */
export const npcEntityTicks = tickFields<EntitySnapshot>({
  civilian: { obj: civilianTicks },
  companion: { obj: companionTicks },
  steering: { obj: npcRouteMemoryTicks },
  escort: { obj: escortTicks },
  infectionRise: { obj: infectionRiseTicks },
  infection: { obj: infectionTicks },
  infected: { obj: infectedTimerTicks },
});
/** `ChunkResidency` wake-up of a slept entity (the infected special timers and `recoverAt`/`deadAt` follow by hand). */
export const sleepEntityTicks = tickFields<EntitySnapshot>({
  infected: { obj: infectedTimerTicks },
  civilian: { obj: civilianSleepTicks },
  infectionRise: { obj: infectionRiseTicks },
  infection: { obj: infectionTicks },
  escort: { obj: escortTicks },
  combat: { obj: combatSleepTicks },
});
/** `Vehicles.restoreTransfer`, per occupant. */
export const transferEntityTicks = tickFields<EntitySnapshot>({
  civilian: { obj: civilianTransferTicks },
  companion: { obj: companionTransferTicks },
  escort: { obj: escortTicks },
  infection: { obj: infectionTicks },
  weapons: { obj: { LEFT: { obj: loadoutSideTransferTicks }, RIGHT: { obj: loadoutSideTransferTicks } } },
});
/**
 * Every tick field of an entity as one checkpoint restore (Mission.restore + Npcs.restore + Vehicles.rebuild) sees it:
 * the coverage reference of tests/engine/tick-fields.test.ts and the single rule flip F7 will apply. Components no
 * restore path shifts today are listed as `skip`.
 */
export const entityTicks = tickFields<EntitySnapshot>({
  ...npcEntityTicks,
  infected: { obj: { ...infectedTimerTicks, ...infectedSpecialTicks } },
  combat: { obj: combatRetryTicks },
  light: { obj: lightTicks },
  vehicle: { obj: { ...vehicleRebuildTicks, ...vehicleRetryTicks } },
  weapons: { obj: { corgiReady: 'truthy', LEFT: { obj: loadoutSideTicks }, RIGHT: { obj: loadoutSideTicks } } },
  traffic: { obj: trafficTicks },
  ashDeath: { obj: { at: 'skip' } },
  noiseTarget: { obj: { until: 'skip' } },
  speedBuff: { obj: { until: 'skip' } },
  hearing: { obj: { lureUntil: 'skip' } },
  barricade: { obj: { hitTick: 'skip' } },
  bicycle: { obj: { lockUntil: 'skip', squashBumpAt: 'skip' } },
  hazard: { obj: { fuseAt: 'skip', activeUntil: 'skip', spreadAt: 'skip' } },
  destructible: { obj: { burningUntil: 'skip' } },
  toy: { obj: { until: 'skip', rearmAt: 'skip' } },
  interactable: { obj: { interruptedAt: 'skip' } },
  locomotion: { obj: { updatedAt: 'skip' } },
  survivor: 'skip',
});
