/** L2 mission state (MissionState.l2): serializable, snapshotted by checkpoints. */
import { tickFields } from '../../core/ticks';
import { boardingTicks, type BoardingState } from '../../sim/vehicles/Boarding';
/** Serializable L2 controller state. Ticks are sim ticks, 0 = not yet. */
export interface L2State {
  phase: 'calm' | 'alarm' | 'ride' | 'arrived' | 'doors' | 'collapse' | 'escape' | 'checkpoint' | 'done';
  alarmAt: number;
  departAt: number;
  arrivedAt: number;
  crewExitAt: number;
  atDoorsAt: number;
  doorsOpenAt: number;
  radioAt: number;
  crossedAt: number;
  gateClosedAt: number;
  /** Start tick for the deterministic, one-at-a-time Engine 3 boarding beat. */
  boardingAt?: number;
  /** The crew and corgi boarding Engine 3 (from the alarm; the boarding service's state). */
  boarding?: BoardingState;
  companionExit?: { x: number; z: number };
  crewExitTo?: ({ x: number; z: number } | null)[];
  truckId: number;
  seated: boolean;
  axe: boolean;
  /** Route progress (metres) and speed (m/s) of the kinematic truck. */
  rideS: number;
  rideV: number;
  crewIds: number[];
  benchIds: number[];
  trappedIds: number[];
  officerIds: number[];
  lineIds: number[];
  doorIds: number[];
  gateIds: number[];
  /** Trapped civilians released so far, and the hidden ambush still waiting at its emergence doors. */
  released: number;
  ambush: { id: number; door: string; at: number }[];
  ambushIds: number[];
  /** Escape population, cluster and their emergence (hidden at a door until `at`). */
  /** `x/z/seen`: where it first appeared and whether that point was inside the camera volume then (omniscience audit). */
  pending: { id: number; door: string; at: number; home: { x: number; z: number }; x?: number; z?: number; seen?: boolean }[];
  escapeIds: number[];
  clusterIds: number[];
  escapeSpawned: boolean;
  /** The places of `l2.escape.hiding` already filled. */
  hidersUsed?: number[];
  clusterSpawned: boolean;
  clusterReached: boolean;
  /** Checkpoints waiting for a calm moment (escape, cluster). */
  cpWait?: string[];
  /** Checkpoint gunfire: last loud event per officer, and the two barks (ticks, 0 = not yet). */
  lastShot?: Record<number, number>;
  keepBackAt?: number;
  runKidAt?: number;
  /** Rescue set piece presentation (PO 10-08): the current speech bubble, scripted trips after the release and the far-street
   * silhouettes (pedestrians with the turned look that cross a street end and vanish; never infected, never hunting). */
  say?: { id: number; text: string; at: number; until: number } | null;
  trips?: { id: number; at: number; helper: number }[];
  /** Released people: tick at which each stops looking back and flees for the checkpoint. */
  flee?: { id: number; at: number }[];
  lurkers?: number[];
}

/** Tick fields of the L2 state (rebased by Mission.restore through the controller's `stateTicks`). */
export const l2Ticks = tickFields<L2State>({
  alarmAt: 'tick',
  departAt: 'tick',
  arrivedAt: 'tick',
  crewExitAt: 'tick',
  atDoorsAt: 'tick',
  doorsOpenAt: 'tick',
  radioAt: 'tick',
  crossedAt: 'tick',
  gateClosedAt: 'tick',
  boardingAt: 'tick',
  ambush: { each: { obj: { at: 'tick' } } },
  pending: { each: { obj: { at: 'tick' } } },
  trips: { each: { obj: { at: 'tick' } } },
  flee: { each: { obj: { at: 'tick' } } },
  boarding: { obj: boardingTicks },
  keepBackAt: 'tick',
  runKidAt: 'tick',
  say: { obj: { at: 'tick', until: 'tick' } },
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** L2 set-piece state; checkpoints snapshot it (ticks are shifted on restore). */
    l2?: L2State;
  }
}
