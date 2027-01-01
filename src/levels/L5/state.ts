/** L5 mission state (MissionState.l5): serializable, snapshotted by checkpoints. */
import { tickFields } from '../../core/ticks';
import type { EscortAlarmState } from '../../sim/npc/escortAlarm';
/** Serializable L5 controller state. Ticks are sim ticks, 0 = not yet. */
export interface L5State {
  phase: 'cellar' | 'emerged' | 'search' | 'metro' | 'shelter' | 'done';
  startAt: number;
  emergedAt: number;
  searchAt: number;
  accountedAt: number;
  metroAt: number;
  lastIntruderAt?: number;
  shutterAt: number;
  doneAt: number;
  /** Tick the exit dip to black began (0 = not yet); the courier moves to the street once it has gone dark. */
  emergeFadeAt?: number;
  /** The five survivors in casting order: entity id and fate (`hidden` until found, then `following`, `dead` or `turned`). */
  survivors: {
    key: string;
    id: number;
    status: 'hidden' | 'following' | 'dead' | 'turned' | 'sheltered';
    foundAt: number;
    cueAt: number;
    lostAt: number;
    hold: number;
    /** Found, and has not said the first words yet: on the way out. */
    speaks?: boolean;
  }[];
  found: number;
  lookoutId: number;
  stationIds: number[];
  infectedIds: number[];
  medkitIds: number[];
  corpseIds: number[];
  fireIds: number[];
  /** Search arrival ledger; corpses remain in the world after this infected is killed. */
  searchRunnerId?: number;
  idleAnchor?: { x: number; z: number; tick: number };
  idleCallAt?: number;
  courierAttackAt?: number;
  idleCalled?: number;
  /** L5-05 search pressure (l5.searchCall): last call tick and searchers spawned so far. */
  searchCallAt?: number;
  searchCalled?: number;
  /** The last sign of life from far off (farCalls.ts). */
  farCallAt?: number;
  /** The places of `l5.hiding` already filled. */
  hidersUsed?: number[];
  /** Sunset gloom, 1 = full sun at the basement exit, falling monotonically; the sun intensity factor the renderer applies. */
  gloom: number;
  /** The latest sign of life the courier heard (HUD ping), and the "Wait!" bark. */
  cue: { key: string; x: number; z: number; until: number; text: string } | null;
  alarm?: EscortAlarmState;
  lastShot: Record<number, number>;
  waitedAt: number;
  infectedMax: number;
  deadAtMetro: number;
}

/** Tick fields of the L5 state (rebased by Mission.restore through the controller's `stateTicks`). */
export const l5Ticks = tickFields<L5State>({
  emergeFadeAt: 'tick',
  startAt: 'tick',
  emergedAt: 'tick',
  searchAt: 'tick',
  accountedAt: 'tick',
  metroAt: 'tick',
  lastIntruderAt: 'tick',
  shutterAt: 'tick',
  doneAt: 'tick',
  waitedAt: 'tick',
  survivors: { each: { obj: { foundAt: 'tick', cueAt: 'tick', lostAt: 'tick' } } },
  idleCallAt: 'tick',
  searchCallAt: 'tick',
  farCallAt: 'tick',
  courierAttackAt: 'tick',
  cue: { obj: { until: 'tick' } },
  alarm: { obj: { until: 'tick' } },
  lastShot: { values: 'tick' },
  idleAnchor: { obj: { tick: 'tick' } },
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** L5 controller state; checkpoints snapshot it (ticks are shifted on restore). */
    l5?: L5State;
  }
}
