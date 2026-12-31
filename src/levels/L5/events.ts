import type { EventRecord, EventPosition, EventIdentity } from '../../core/EventBus';
/** Level 5's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L5: /** E23 beats: the courier steps out, the objective appears, all five are accounted for, the shutter rolls down and hits the ground, the group is sheltered. */
    | EventRecord<'l5.emerged' | 'l5.searching' | 'l5.accounted' | 'l5.shutter' | 'l5.shut' | 'l5.sheltered'>
      /** E23 sign of life (audio cue with a position and a subtitle, heard within 25 m), a survivor found, a survivor lost, a follower calling "Wait!". */
      | EventRecord<'l5.cue'> & { key: string; text: string; distance: number } & EventPosition
      | EventRecord<'l5.found'> & { key: string; count: number } & EventIdentity<number>
      | EventRecord<'l5.lost'> & { key: string; cause: 'dead' | 'turned' } & EventIdentity<number>;
  }
}
