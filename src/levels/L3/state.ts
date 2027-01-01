/** L3 mission state (MissionState.l3): serializable, snapshotted by checkpoints. */
import type { HouseEmergence } from '../../sim/outbreak/HouseEmergence';
import { tickFields } from '../../core/ticks';
/** Serializable L3 controller state. Ticks are sim ticks, 0 = not yet. */
export interface L3State {
  phase: 'yard' | 'attack' | 'fallback' | 'corridor' | 'done';
  handgunAt: number;
  attackAt: number;
  fallbackAt: number;
  fallbackCause: '' | 'time' | 'turned' | 'inside';
  crossedAt: number;
  doneAt: number;
  /** Tick the officers left in the yard pulled its gates shut behind the squad (0 = open). */
  gatesClosedAt: number;
  /** Tick the crowd pushed the street gate down (absent or 0 = it stood). */
  gateBurstAt?: number;
  /** Finale chase packs and boom closure are checkpoint state, never renderer state. */
  waitingIds?: number[];
  finaleAt?: number;
  finaleNextAt?: number;
  finalePacks?: number[];
  finaleIds?: number[];
  barrierClosedAt?: number;
  /** Finale surges: since when the current group waits at the staging point, the last release, the released pursuers. */
  stagedAt?: number;
  surgeAt?: number;
  surgedIds?: number[];
  /** Evacuation beat (the 15 s after the crossing): who boards the EVAC buses, and how many radio lines were sent. */
  evacIds?: number[];
  evacRadio?: number;
  /** Who is on the way through the door of the bus: where from, and how far. */
  evacFrom?: Record<number, { x: number; z: number }>;
  evacWay?: Record<number, number>;
  /** All police (posts + squad designates), the squad designates, soldiers and medkit pickups. */
  officerIds: number[];
  squadIds: number[];
  soldierIds: number[];
  medkitIds: number[];
  /** The live squad after the fallback (`farSince`: tick it first strayed beyond 40 m) and every loss with its cause. */
  squad: { id: number; farSince: number }[];
  lost: { id: number; cause: 'bite' | 'kill' | 'separated'; tick: number }[];
  turnedOfficers: number[];
  /** Station waves still waiting at their emergence points (`id` 0 = not yet out). */
  waves: { id: number; dir: 'river' | 'blvd' | 'oak' | 'commerce' | 'station'; source?: 'yard-cover' | 'runner'; at: number; wave: number }[];
  waveIds: number[];
  /** The station's yard door, and the infected officers on their way out of it. */
  stationDoor?: HouseEmergence;
  wavesSpawned: number;
  /** Corridor population: segments populated, the planned emergences (with their first visible point for the audit) and ids. */
  populated: boolean[];
  /** Authored Alpha encounters on the route (spawn tick per entry, 0 = not yet) and their entity ids. */ alphaAt?: number[];
  alphaIds?: number[];
  pending: {
    id: number;
    door: string;
    home: { x: number; z: number };
    segment: number;
    at: number;
    x?: number;
    z?: number;
    seen?: boolean;
    horde?: boolean;
    streetExtra?: boolean;
    targetId?: number;
    kind?: 'spill' | 'pressure';
  }[];
  segmentIds: number[][];
  /** Forward pressure: furthest progress (x) and when it last grew; emergences behind it. */
  furthest: number;
  furthestAt: number;
  pressureAt: number;
  pressureIds: number[];
  /** Highest segment entered (-1 yard), squad size at each segment end, last gunshot tick per shooter, infected retired out of view. */
  segment: number;
  cpWait?: string[];
  cpSeen?: string[];
  segmentSquad: number[];
  lastShot: Record<number, number>;
  retired: number;
  /** Side-street spills per cross-link (count, last tick) and the infected they brought out. */
  spills: Record<string, { n: number; at: number }>;
  spillIds: number[];
  /** The one avenue without a segment-3 horde pack (seeded). */
  hordeStreet?: 'blvd' | 'commerce' | 'oak';
}

/** Tick fields of the L3 state (rebased by Mission.restore through the controller's `stateTicks`). */
export const l3Ticks = tickFields<L3State>({
  handgunAt: 'tick',
  attackAt: 'tick',
  fallbackAt: 'tick',
  crossedAt: 'tick',
  doneAt: 'tick',
  furthestAt: 'tick',
  pressureAt: 'tick',
  finaleAt: 'tick',
  finaleNextAt: 'tick',
  stagedAt: 'tick',
  surgeAt: 'tick',
  waves: { each: { obj: { at: 'tick' } } },
  pending: { each: { obj: { at: 'tick' } } },
  stationDoor: { obj: { walking: { each: { obj: { until: 'tick' } } }, next: 'tick' } },
  squad: { each: { obj: { farSince: 'tick' } } },
  lastShot: { values: 'tick' },
  spills: { values: { obj: { at: 'tick' } } },
  gatesClosedAt: 'tick',
  gateBurstAt: 'tick',
  barrierClosedAt: 'tick',
  lost: { each: { obj: { tick: 'tick' } } },
  alphaAt: 'tick',
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** L3 controller state; checkpoints snapshot it (ticks are shifted on restore). */
    l3?: L3State;
  }
}
