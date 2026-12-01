/** Level 2's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L2: /** E20 set-piece beats, in order (AC06): alarm, departure, arrival, crew exit, crew at the doors, doors open, radio, gate closed. */
    | {
          tick: number;
          type:
            | 'l2.alarm'
            | 'l2.truckDeparted'
            | 'l2.truckArrived'
            | 'l2.crewExit'
            | 'l2.firefightersAtDoors'
            | 'l2.doorsOpen'
            | 'l2.radio'
            | 'l2.gateClosed';
        }
      /** E20 rescue set piece sound (PO 10-08): muffled banging and screams behind the glass, the forcing, distant danger. Audio only. */
      | { tick: number; type: 'l2.cue'; cue: string; position: { x: number; z: number }; gain?: number; lowpass?: number };
  }
}
