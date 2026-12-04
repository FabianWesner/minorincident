import type { EventRecord, EventIdentity, EventPosition } from '../../core/EventBus';
/** Level 7's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L7: /** L7 group warning remains audible and has a viewport-edge caption, even when its speaker is far behind. */
    EventRecord<'l7.follower-alarm'> & { kind: 'wait' | 'attack' | 'lost'; } & EventIdentity<number> & EventPosition;
  }
}
