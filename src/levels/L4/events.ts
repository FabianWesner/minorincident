import type { EventRecord } from '../../core/EventBus';
/** Level 4's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L4: /** E22 beats: the convoy rolls and stops, the machine gun is issued, the first turn, the war starts, a tank round, a helicopter pass, an HMG burst, the line breaks, the cellar door is barred. */
    | EventRecord<| 'l4.convoyStarted'
            | 'l4.convoyArrived'
            | 'l4.gun'
            | 'l4.war'
            | 'l4.heliWithdrawn'
            | 'l4.descended'
            | 'l4.doorBarred'
            | 'l4.battle'
            | 'l4.key'>
      | EventRecord<'l4.siren'> & { at: { x: number; z: number }; lured: number }
      | EventRecord<'l4.firstTurn'> & { ids: number[]; humansNear: number }
      | EventRecord<'l4.lineBreaks'> & { cause: 'time' | 'beats' | 'forced' | 'siren' }
      | EventRecord<'l4.beat'> & { beat: 'line-1' | 'nests' | 'armor'; cause: 'overrun' | 'forced'; soldiers: number; inside: number }
      | EventRecord<'l4.wave'> & { wave: number; count: number; edges: number[] }
      | EventRecord<'l4.tankFire'> & { from: { x: number; z: number }; to: { x: number; z: number }; shot: number }
      | EventRecord<'l4.squad'> & { phase: 'called' | 'arrived' | 'loss'; ids: number[]; team?: number; alive?: number }
      | EventRecord<'l4.heliPass'> & { from: { x: number; z: number }; to: { x: number; z: number } };
  }
}
