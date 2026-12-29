/**
 * L10 mission state (MissionState.cureFront / MissionState.epilogue): the released cure's spreading front and the ending
 * (playable epilogue, title, credits, thanks). Serializable and snapshotted with the mission; the cure resume record
 * (cureSave.ts) validates the same shape. Shared code never reads these fields: it asks the level through its controller
 * (result timing, auto-continue) and its presentation (`effects.tide`, `story.ending`).
 */

/** Authoritative cure distance is metres; elapsed is fixed ticks, independent of render quality. */
export interface CureFrontState {
  releasedAt: number;
  elapsed: number;
  radius: number;
  fronts: { x: number; z: number; distance: number }[];
  affectedIds: number[];
}

/** Release-relative presentation clock and once-only cast ledger, saved with the mission/chunks. */
export interface EpilogueState {
  phase: 'playable' | 'title' | 'credits' | 'thanks' | 'done';
  phaseTicks: number;
  survivors: number[];
  approaching: number[];
  groupsAuthored: boolean;
}

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** The released cure's front (L10). */
    cureFront?: CureFrontState;
    /** The ending after the cure release (L10). */
    epilogue?: EpilogueState;
  }
}
