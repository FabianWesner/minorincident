import type { EventRecord, EventIdentity, EventPosition } from '../../core/EventBus';
/** Level 6's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L6:
      | EventRecord<'l6.breach1' | 'l6.breach2' | 'l6.abandon' | 'l6.exit'>
      | EventRecord<'l6.straggler' | 'l6.collected' | 'l6.rejoined' | 'l6.gate-closed' | 'l6.gate-broken'> & EventIdentity<number>
      | EventRecord<'l6.bang'> & { breach: number; } & EventPosition
      | EventRecord<'l6.hatch-broken'> & { door: number };
  }
}
