/** L6 mission state (MissionState.l6): serializable, snapshotted by checkpoints. */
import { tickFields } from '../../core/ticks';
/** E24 checkpoint state. Times are simulation ticks. */
export interface L6State {
  alarm?: { key: string; id: number; x: number; z: number; text: string; until: number; kind: 'attack' | 'lost' };
  /** Checkpointed dialogue uses the same HUD bubble as earlier story levels. */
  say?: { id: number; text: string; at: number; until: number };
  phase: 'shelter' | 'first' | 'fails' | 'retreat' | 'exit' | 'done';
  startAt: number;
  breach1At: number;
  breach2At: number;
  abandonAt: number;
  nextWave: number;
  firstBang: boolean;
  secondBang: boolean;
  leaderX: number;
  leaderZ: number;
  paused: boolean;
  flashlight: boolean;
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
    /** The courier clicked the gate; she closes it on arrival without E. */ requested?: boolean;
  }[];
  /** Current service gate interaction target; independent of the fixed objective ring. */
  gateTargetId?: number | null;
  /** Tunnel entries. PO 10-20 #64: `switchId` is the hatch prompt; a closed hatch (`closedAt`) holds its arrivals, who bash it (`hits` left) until it breaks (`brokenAt`). */
  entries?: {
    door: number;
    warnedAt: number;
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
  waitFor?: { kind: 'fetch' | 'bring' | 'rear'; id: number };
  /** QA 10-21 #88: tick a different `waitFor` reason was first asked for (0 = agrees); it is shown after `strayDwellS`. */
  waitFlipAt?: number;
  tailX?: number;
  arrivals?: { remaining: number; door: number; nextAt: number };
  infectedIds: number[];
  spawnLog: { id: number; door: number; x: number; z: number; tick: number; wave: number; offscreen: boolean }[];
  spawnRefusals: { cap: number; reserved?: number; offscreen: number; snap: number; hatch?: number };
  distantRecycled?: number;
}

/** Checkpoint rebase of the L6 timeline (`LevelSixSubway.restore`). */
export const l6Ticks = tickFields<L6State>({
  entries: { each: { obj: { warnedAt: 'truthy', nextAt: 'truthy', closedAt: 'truthy', hitAt: 'truthy', brokenAt: 'truthy' } } },
  arrivals: { obj: { nextAt: 'always' } },
  alarm: { obj: { until: 'always' } },
  startAt: 'truthy',
  breach1At: 'truthy',
  breach2At: 'truthy',
  abandonAt: 'truthy',
  nextWave: 'truthy',
  exitAt: 'truthy',
  gateAt: 'truthy',
  injuryLineAt: 'truthy',
  lastShot: 'truthy',
  gates: { each: { obj: { closedAt: 'truthy' } } },
  say: { obj: { at: 'skip', until: 'skip' } },
  strayFlipAt: 'skip',
  waitFlipAt: 'skip',
  spawnLog: { each: { obj: { tick: 'skip' } } },
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    l6?: L6State;
  }
}
