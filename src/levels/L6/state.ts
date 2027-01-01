/** L6 mission state (MissionState.l6): serializable, snapshotted by checkpoints. */
import { tickFields } from '../../core/ticks';
import type { EscortAlarmState } from '../../sim/npc/escortAlarm';
import type { HouseEmergence } from '../../sim/outbreak/HouseEmergence';
/** E24 checkpoint state. Times are simulation ticks. */
export interface L6State {
  alarm?: EscortAlarmState;
  /** Checkpointed dialogue uses the same HUD bubble as earlier story levels. */
  say?: { id: number; text: string; at: number; until: number };
  phase: 'shelter' | 'first' | 'fails' | 'retreat' | 'exit' | 'done';
  startAt: number;
  breach1At: number;
  breach2At: number;
  abandonAt: number;
  /** Enough people were bitten: the retreat is called, and begins a moment later. */
  overrunAt?: number;
  nextWave: number;
  firstBang: boolean;
  secondBang: boolean;
  leaderX: number;
  leaderZ: number;
  paused: boolean;
  flashlight: boolean;
  flashlightOff?: boolean;
  mainPower: boolean;
  emergency: boolean;
  exitAt: number;
  gateAt: number;
  injuryLineAt: number;
  lastShot: number;
  mid: boolean;
  platform: boolean;
  pressureCheckpoint?: boolean;
  survivors: {
    key: string;
    id: number;
    injured: boolean;
    routine: 'guard' | 'sit' | 'talk' | 'treat' | 'rest' | 'share';
    status: 'shelter' | 'following' | 'dead' | 'turned' | 'out';
    straggler: boolean;
    collected: boolean;
    rejoined: boolean;
    hold: number;
  }[];
  /** `passed`: the walking column and a living majority went through, with no unrejoined straggler before this gate; its checkpoint was taken. */
  gates: {
    id: number;
    x: number;
    closedAt: number;
    hold: number;
    passed?: boolean;
    /** Infected bashed the closed gate open (PO 12-16: after its five shut seconds). */ brokenAt?: number;
    /** The "buckling" warning was shown once. */ buckling?: boolean;
  }[];
  /** Current service gate interaction target; independent of the fixed objective ring. */
  gateTargetId?: number | null;
  /** Tunnel entries. PO 10-20 #64: `switchId` is the hatch prompt; a closed hatch (`closedAt`) holds its arrivals, who bash it (`hits` left) until it breaks (`brokenAt`). */
  entries?: {
    door: number;
    warnedAt: number;
    /** Somebody comes through it: the grille falls in. */
    openAt?: number;
    remaining: number;
    nextAt: number;
    switchId?: number;
    closedAt?: number;
    hits?: number;
    hitAt?: number;
    brokenAt?: number;
    reopenRemaining?: number;
  }[];
  pushHintShown?: boolean;
  /** PO 10-20 #65: the courier drifted away from the walking group; the objective points back at it. */
  strayed?: boolean;
  /** QA 10-21 #84: tick the distance first asked for the other `strayed` value (0 = agrees); flips only after `strayDwellS`. */
  strayFlipAt?: number;
  /** QA 10-21 #83: why the group holds at a gate (`fetch`/`bring` an injured straggler by id, or cover the `rear`); `tailX` its last healthy walker. */
  waitFor?: { kind: 'fetch' | 'bring' | 'rear' | 'lead'; id: number };
  /** QA 10-21 #88: tick a different `waitFor` reason was first asked for (0 = agrees); it is shown after `strayDwellS`. */
  waitFlipAt?: number;
  tailX?: number;
  /** The openings infected have come through so far, by door (subway/doorways.ts). */
  doorways?: Record<number, HouseEmergence & { /** The leaves gave way. */ openAt?: number }>;
  arrivals?: { remaining: number; door: number; nextAt: number };
  infectedIds: number[];
  spawnLog: { id: number; door: number; x: number; z: number; tick: number; wave: number }[];
  spawnRefusals: { cap: number; reserved?: number; hatch?: number };
  distantRecycled?: number;
}

/** Tick fields of the L6 state (rebased by Mission.restore through the controller's `stateTicks`). */
export const l6Ticks = tickFields<L6State>({
  entries: { each: { obj: { warnedAt: 'tick', openAt: 'tick', nextAt: 'tick', closedAt: 'tick', hitAt: 'tick', brokenAt: 'tick' } } },
  doorways: { values: { obj: { next: 'tick', openAt: 'tick', walking: { each: { obj: { until: 'tick', startAt: 'tick' } } } } } },
  arrivals: { obj: { nextAt: 'tick' } },
  alarm: { obj: { until: 'tick' } },
  startAt: 'tick',
  breach1At: 'tick',
  breach2At: 'tick',
  abandonAt: 'tick',
  overrunAt: 'tick',
  nextWave: 'tick',
  exitAt: 'tick',
  gateAt: 'tick',
  injuryLineAt: 'tick',
  lastShot: 'tick',
  gates: { each: { obj: { closedAt: 'tick', brokenAt: 'tick' } } },
  say: { obj: { at: 'tick', until: 'tick' } },
  strayFlipAt: 'tick',
  waitFlipAt: 'tick',
  spawnLog: { each: { obj: { tick: 'tick' } } },
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    l6?: L6State;
  }
}
