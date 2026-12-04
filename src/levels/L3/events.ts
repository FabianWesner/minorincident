import type { EventRecord, EventIdentity, EventSource, EventPosition } from '../../core/EventBus';
/** Level 3's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L3: /** E21 beats: the attack starts, a wave emerges, the fallback (first-of rule), a squad member is lost, a segment is entered, the zone line crossed. */
    | EventRecord<'l3.handgun' | 'l3.attack' | 'l3.crossed'>
      | EventRecord<'l3.surge'> & { count: number }
      | EventRecord<'l3.wave'> & { wave: number; count: number }
      | EventRecord<'l3.fallback'> & { cause: 'time' | 'turned' | 'inside'; squad: number[] }
      | EventRecord<'l3.squad-lost'> & { cause: 'bite' | 'kill' | 'separated' } & EventIdentity<number>
      | EventRecord<'l3.segment'> & { segment: number; squad: number }
      | EventRecord<'l3.gunfire'> & EventSource & EventPosition;
  }
}
