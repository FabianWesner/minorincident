/** L1 mission state (MissionState.l1): serializable, snapshotted by checkpoints. */
import { tickFields } from '../../core/ticks';
import type { HouseEmergence } from '../../sim/outbreak/HouseEmergence';

/** Serializable L1 v2 story state; lives in MissionState so checkpoints snapshot it (ticks are shifted on restore). */
export interface L1State {
  phase: 'morning' | 'handover' | 'calm' | 'accident' | 'spread';
  carrying: boolean;
  delivered: boolean;
  away: boolean;
  techId: number;
  /** Handover and accident timeline in sim ticks; 0 = not scheduled. */
  hx: number;
  hz: number;
  handoverAt: number;
  deliveredAt: number;
  flickerAt: number;
  exitAt: number;
  warned: boolean;
  fired: number;
  exitIds: number[];
  exitHeadingsDeg: number[];
  runs: {
    id: number;
    dx: number;
    dz: number;
    speed: number;
    until: number;
    via?: { x: number; z: number };
    rushAt?: number;
    /** Came out of this refuge door (beat 9 house). */ door?: number;
  }[];
  turnedIds: number[];
  escapedIds: number[];
  graceUntil: number;
  /**
   * Beat 9 (PO rule 2026-10-07): the one house near the garage whose residents come out of its front door one by one
   * (HouseEmergence: `house` the placement id, '' = none in range; `x, z` the threshold; `next` the tick of the next
   * resident; `ids` the residents out so far).
   */
  house: HouseEmergence | null;
  /** The lab accident: the four staff walking out of the annex front door behind the technician (HouseEmergence). */
  labExit?: HouseEmergence | null;
  /** PO 10-10 authored street groups: stable member ids, retained across respawns. */
  streetGroups?: { x: number; z: number; ids: number[] }[];
  /** PO UAT story beats: the running beat (camera framing + input lock), finished beats and the beat actors. */
  beat?: {
    id: 'pickup' | 'handover' | 'garage';
    start: number;
    until: number;
    actor: number;
    fx: number;
    fz: number;
    ax: number;
    az: number;
    mx: number;
    mz: number;
  } | null;
  /** The story bubble on screen (speaker 0 = caption): readable until `until`, the beat holds while it reads. */
  say?: { id: number; text: string; at: number; until: number } | null;
  beatsDone?: string[];
  clerkId?: number;
  firefighterId?: number;
  firefighterNext?: number;
  /** Door-to-courier walking routes of the clerk (pickup) and the technician (hand-over): behind the door, door plane,
   * outside the facade, navigation corners, meeting point (src/levels/L1/doorRoute.ts). */
  clerkRoute?: { x: number; z: number }[] | null;
  techRoute?: { x: number; z: number }[] | null;
}

/** Checkpoint rebase of the L1 story timeline (`LevelOneOutbreak.restore`). */
export const l1Ticks = tickFields<L1State>({
  handoverAt: 'truthy',
  deliveredAt: 'truthy',
  flickerAt: 'truthy',
  exitAt: 'truthy',
  graceUntil: 'truthy',
  beat: { obj: { start: 'always', until: 'always' } },
  say: { obj: { at: 'always', until: 'always' } },
  house: { obj: { next: 'truthy', walking: { each: { obj: { until: 'always' } } } } },
  labExit: { obj: { walking: { each: { obj: { until: 'always' } } }, next: 'skip' } },
  runs: { each: { obj: { until: 'always', rushAt: 'skip' } } },
  firefighterNext: 'skip',
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** L1 v2 story state (technician, accident timeline, infected exits, result counters). */
    l1?: L1State;
  }
}
