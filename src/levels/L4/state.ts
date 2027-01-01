/** L4 mission state (MissionState.l4): serializable, snapshotted by checkpoints. */
import type { HouseEmergence } from '../../sim/outbreak/HouseEmergence';
import { tickFields } from '../../core/ticks';
/** Serializable L4 controller state. Ticks are sim ticks, 0 = not yet. */
export interface L4State {
  phase: 'convoy' | 'plaza' | 'war' | 'collapse' | 'cellar' | 'done';
  rideAt: number;
  arrivedAt: number;
  /** She has reported to the quartermaster, who now hands her the gun (`issue.ts`). */
  issueAt: number;
  gunAt: number;
  turnDueAt: number;
  turnAt: number;
  warAt: number;
  lineBreakAt: number;
  lineCause: '' | 'time' | 'beats' | 'forced' | 'siren';
  /** PO 2026-12-16 opening flow (MG -> key -> siren -> cellar): the cellar key taken at the armoury truck, the town-hall siren sounded,
   * its lure running until `sirenUntil` (0 = not yet), and the armoury truck set piece. */
  keyAt?: number;
  sirenAt?: number;
  sirenUntil?: number;
  armouryId?: number;
  /** PO 2026-12-21: squad Bravo, called by the siren: first fireteam due at `squadAt`, its soldiers, fireteams called,
   * losses already reported and the tick it reported in position (0 = not yet). */
  squadAt?: number;
  /** The radio said the free fight is getting worse (PO 2026-12-17, `opening.worseS` after the turn). */
  postAt?: number;
  squadIds?: number[];
  squadTeams?: number;
  squadLosses?: number;
  squadInAt?: number;
  descendAt: number;
  barredAt: number;
  doneAt: number;
  markerAt: number;
  /** Convoy: entity ids head first, arc length of each, the common speed, and whether the courier is seated in the player bus. */
  convoyIds: number[];
  convoyS: number[];
  convoyV: number;
  seated: boolean;
  /** People: evacuees from the buses, the evacuees who turn, soldiers (`qmId` the quartermaster, `hmgIds` the gunners), residents, medkits. */
  evacueeIds: number[];
  turnerIds: number[];
  soldierIds: number[];
  qmId: number;
  hmgIds: number[];
  residentIds: number[];
  medkitIds: number[];
  /** Armed civilians (weapon assigned at spawn, drawn and used from the turn on). */
  armed: { id: number; weapon: 'pistol' | 'hunting-rifle' | 'pipe' | 'bat' | 'crowbar'; armedAt: number }[];
  /** Counts at the beats the acceptance checks compare. */
  soldiersAtTurn: number;
  civiliansAtTurn: number;
  infectedAtT30: number;
  killsAtBreak: number;
  infectedAtBreak: number;
  soldiersAtBreak: number;
  soldiersAtCellar: number;
  /** The war: waves emerged, the next wave tick, infected brought from the street edges, and the collapse waves. */
  alphaIds: number[];
  alphaAnchors: string[];
  wave: number;
  waveAt: number;
  pend: number[];
  carIds: number[];
  emergedIds: number[];
  collapseWaveAt: number;
  collapseIds: number[];
  collapseWaves: number;
  collapseEdgeCursor?: number;
  collapseRetireWave?: number;
  /** Scheduled collapse quotas awaiting actual admission, also included in pend. */
  collapsePend?: number[];
  /**
   * PO 10-13 spread arrivals: per street edge the tick of its next small group and its next emergence point (cursor into its `l4Emergence`
   * points); queued exterior breach pressure (tick/cursor/count); `origin` identifies the street or wire source for each arrived id.
   */
  edgeNext: number[];
  edgeCursor: number[];
  perimeterAt: number;
  perimeterCursor: number;
  perimeterPending: number;
  origin: Record<number, number>;
  churchDoor?: HouseEmergence;
  alarmPending: number;
  alarmCursor: number;
  /** PO 2026-11-30: opening-wave members given the spearhead grace. */ war0Spear?: number;
  /** PO 10-13 perimeter: the jersey barriers that close the convoy gate (entity ids) and the next "stay inside" call. */
  gateIds: number[];
  barkAt: number;
  /** Collapse: infected planned at doors along both routes (emerge out of view) and the soldier pockets still to be placed. */
  pendingDoor: { id: number; door: string; reserved?: boolean; roster?: 'heavy' | 'alpha'; home: { x: number; z: number } }[];
  pockets: number[];
  /** Successful admissions per pocket; retained across retries and checkpoints. */
  pocketSpawned?: Record<number, number>;
  /** Spectacle: tank (route progress, next shot, shots fired), helicopter, HMG bursts, fuel truck and the live damage. */
  tankId: number;
  tankS: number;
  tankFireAt: number;
  tankShots: number;
  tankPhase: 'off' | 'enter' | 'hold' | 'silent' | 'gone';
  /** The collapse director (l4-collapse): the three lines, their soldiers and break ticks, the Alpha jobs and the counters the report reads. */
  director: L4Director;
  heliId: number;
  heliAngle: number;
  heliPhase: 'off' | 'arrive' | 'orbit' | 'withdraw' | 'gone';
  heliAt: number;
  heliBurstAt: number;
  heliBurst: number;
  heliShots: number;
  heliTarget: { x: number; z: number } | null;
  hmgBursts: number;
  hmgLastAt: Record<number, number>;
  fuelId: number;
  craterId: number;
  burning: number[];
  fires: number;
  glass: number[];
  scorch: number;
  lastShot: Record<number, number>;
  /** PO 10-23 wall breaches: when an Alpha was announced at a breach site and when the wall there fell (ticks, 0 = not yet), its admitted
   * follow-up count, and the walkable outside→inside crossing pair of the fallen site (recorded when it opens; see `breachMouth`). */
  breaches?: Partial<
    Record<
      'west' | 'north' | 'south',
      {
        announcedAt: number;
        openAt: number;
        arrivals?: number;
        mouth?: { outer: { x: number; z: number }; inner: { x: number; z: number } };
      }
    >
  >;
  /** Kills by the player and by allies (soldiers, armed civilians) since the turn; the kill share check reads these. */
  kills: { player: number; soldiers: number; armedCivilians: number; unarmedCivilians: number; heli: number; tank: number; other: number };
}
export interface L4Line {
  id: 'line-1' | 'nests' | 'armor';
  /** Soldiers holding this line (survivors of the previous line join it when they fall back). */
  soldierIds: number[];
  size: number;
  brokeAt: number;
  cause: '' | 'overrun' | 'forced';
  pushAt: number;
  pushes: number;
}
export interface L4Director {
  lines: L4Line[];
  alphaJobs: {
    alphaId: number;
    job: 'line' | 'west' | 'north' | 'south' | 'armor';
    stage: 'walk' | 'charge' | 'slam' | 'tank' | 'done';
    startedAt: number;
    hold?: { x: number; z: number };
    breach?: 'west' | 'north' | 'south';
  }[];
  /** Alpha hits that knocked a soldier down, E26 slots broken, people who turned inside a line, infected spawned by the director, the soldiers cut off. */
  knockdowns: number;
  barricades: number;
  turnedInside: number;
  spawned: number;
  cutOff: number[];
  /** Retained retreat cohort demand when ordinary concurrency admission is full. */
  cutOffPending?: number;
  cutOffSource?: { x: number; z: number };
  swarmedAt: number;
  fallBackAt: number;
  settled: number;
  /** Tick the next street car catches fire after the line break (staggered so the blasts do not land in one frame); 0 = none pending. */
  burnAt: number;
  /** Bitten refugees the director sends in through the line (they run behind a soldier and turn there at `turnAt` or on arrival). */
  refugees?: { id: number; turnAt: number }[];
}

/** Tick fields of the L4 state (rebased by Mission.restore through the controller's `stateTicks`). */
export const l4Ticks = tickFields<L4State>({
  rideAt: 'tick',
  arrivedAt: 'tick',
  issueAt: 'tick',
  gunAt: 'tick',
  turnDueAt: 'tick',
  churchDoor: { obj: { walking: { each: { obj: { until: 'tick' } } }, next: 'tick' } },
  turnAt: 'tick',
  warAt: 'tick',
  lineBreakAt: 'tick',
  keyAt: 'tick',
  sirenAt: 'tick',
  sirenUntil: 'tick',
  squadAt: 'tick',
  postAt: 'tick',
  squadInAt: 'tick',
  descendAt: 'tick',
  barredAt: 'tick',
  doneAt: 'tick',
  markerAt: 'tick',
  waveAt: 'tick',
  collapseWaveAt: 'tick',
  tankFireAt: 'tick',
  heliAt: 'tick',
  heliBurstAt: 'tick',
  director: {
    obj: {
      lines: { each: { obj: { brokeAt: 'tick', pushAt: 'tick' } } },
      alphaJobs: { each: { obj: { startedAt: 'tick' } } },
      swarmedAt: 'tick',
      fallBackAt: 'tick',
      burnAt: 'tick',
      refugees: { each: { obj: { turnAt: 'tick' } } },
    },
  },
  armed: { each: { obj: { armedAt: 'tick' } } },
  lastShot: { values: 'tick' },
  hmgLastAt: { values: 'tick' },
  barkAt: 'tick',
  edgeNext: { each: 'tick' },
  perimeterAt: 'tick',
  breaches: { values: { obj: { announcedAt: 'tick', openAt: 'tick' } } },
});

declare module '../../sim/missions/types' {
  interface LevelStates {
    /** L4 controller state; checkpoints snapshot it (ticks are shifted on restore). */
    l4?: L4State;
  }
}
