/** L5 mission state (MissionState.l5): serializable, snapshotted by checkpoints. */
import { tickFields } from '../../core/ticks';
/** Serializable L5 controller state. Ticks are sim ticks, 0 = not yet. */
export interface L5State {
  phase: 'cellar' | 'emerged' | 'search' | 'metro' | 'shelter' | 'done';
  startAt: number;
  emergedAt: number;
  searchAt: number;
  accountedAt: number;
  metroAt: number;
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
  /** Sunset gloom, 1 = full sun at the basement exit, falling monotonically; the sun intensity factor the renderer applies. */
  gloom: number;
  /** The latest sign of life the courier heard (HUD ping), and the "Wait!" bark. */
  cue: { key: string; x: number; z: number; until: number; text: string } | null;
  alarm?: { key: string; id: number; x: number; z: number; text: string; until: number; kind: 'attack' | 'lost' };
  lastShot: Record<number, number>;
  waitedAt: number;
  infectedMax: number;
  deadAtMetro: number;
}

/** Checkpoint rebase of the L5 timeline (`LevelFiveAftermath.restore`; `idleAnchor` is dropped there instead). */
export const l5Ticks = tickFields<L5State>({
  emergeFadeAt: 'truthy',
  startAt: 'truthy',
  emergedAt: 'truthy',
  searchAt: 'truthy',
  accountedAt: 'truthy',
  metroAt: 'truthy',
  shutterAt: 'truthy',
  doneAt: 'truthy',
  waitedAt: 'truthy',
  survivors: { each: { obj: { foundAt: 'truthy', cueAt: 'truthy', lostAt: 'truthy' } } },
  idleCallAt: 'defined',
  courierAttackAt: 'defined',
  cue: { obj: { until: 'always' } },
  alarm: { obj: { until: 'always' } },
  lastShot: { values: 'always' },
  idleAnchor: { obj: { tick: 'skip' } },
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** L5 controller state; checkpoints snapshot it (ticks are shifted on restore). */
    l5?: L5State;
  }
}
