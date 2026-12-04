/** Serialized vehicle occupants, durability state, native car records and level transfer payloads. */
import type { EntitySnapshot } from '../world/types';
import type { VehicleBody } from './VehicleBody';

/** Serialized vehicle component. Native handles live only in Vehicles.cars. */
export interface VehiclePassenger {
  id: number;
  seat?: number;
  /** Persist transition and civilian routine ownership with the ordinary entity checkpoint. */
  started: number;
  phase: 'enter' | 'seated' | 'exit';
  from: EntitySnapshot['transform'];
  to?: EntitySnapshot['transform'];
  side?: number;
  pauseUntil: number;
  floorY?: number;
  story?: NonNullable<EntitySnapshot['civilian']>['story'];
}
/** Plain transfer payload: weapons and every living occupant retain their own components/IDs. */
export interface VehicleTransfer {
  vehicle: EntitySnapshot;
  occupants: EntitySnapshot[];
  infiniteCharges: boolean;
  tick: number;
}
/** Entity-owned overlap and attack timers survive ordinary checkpoint rebuilds. */
interface APCContact {
  contactId: number | null;
  separatedAt: number | null;
  windupAt: number | null;
  attackId: number | null;
  cooldownUntil: number;
}
/** Obstacle/wreck contact onset ledger entry (one per logical obstacle, whatever its collider count). */
interface APCObstacleContact {
  contactId: number | null;
  separatedAt: number | null;
}
/** Authored wreck: several colliders, one logical obstacle id (an entity id or any caller-owned unique number). */
export interface WreckBox {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}
export interface VehicleState {
  apcContacts?: { sequence: number; infected: Record<number, APCContact>; obstacles?: Record<number, APCObstacleContact> };
  /** Boarders retain their climb and next bite across saves/checkpoints. */
  apcBoarders?: Record<number, { startedAt: number; nextHit: number; side?: number }>;
  /** Stall hatch fairness. While `boardSpacing` > 0 the next infected may only climb aboard `boardSpacing` ticks after the previous one (`nextBoardAt`). */
  boardSpacing?: number;
  nextBoardAt?: number;
  /** Legacy serialized diagnostic field; player drive code no longer applies impact stalls. */
  impactStallUntil?: number;
  /** Short momentum protection after a vehicle rams infected, while forward throttle stays held. */
  ramImpactUntil?: number;
  /** PO 2026-11-25 (hatch holds: "I cannot move. I can just stay there and shoot"): while set, a floor vehicle can be left with E. */
  exitOpen?: boolean;
  scripted?: boolean;
  scriptedExplosionEmitted?: boolean;
  /** Cumulative damage stage (0 none, 1 <=75%, 2 <=50%, 3 <=25%, 4 = 0%); persisted so a reload restores it without replaying cues. */
  stage?: number;
  passengers?: VehiclePassenger[];
  speed: number;
  forwardSpeed: number;
  steer: number;
  braking: boolean;
  boosting: boolean;
  /** Authored body variant, persisted with the vehicle snapshot. */
  decay?: 'wrecked' | 'burned';
  braced?: boolean;
  driver: number | null;
  attached: number[];
  damage: 'normal' | 'smoking' | 'burning' | 'exploded';
  explodeAt: number | null;
  stuck: boolean;
  recoveringUntil: number;
}
export interface Car {
  entity: EntitySnapshot;
  physics: VehicleBody;
  doorTicks: number;
  noEnterUntil: number;
  hits: Map<number, number>;
  crashAt: number;
  bumpAt?: number;
  parked?: boolean;
  /** Level-authored numeric controls reconstructed from mission state; deliberately transient, not part of entity saves. */
  stagedTiltCapRadians?: number;
  engineSoundCadence?: number;
  passengerExitSearchDepth?: number;
}
export interface CarTransition {
  carId: number;
  kind: 'enter' | 'exit';
  tick: number;
  side: number;
  from: { x: number; y: number; z: number; yaw: number };
}
