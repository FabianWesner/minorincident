/** Level 3's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L3: /** E21 beats: the attack starts, a wave emerges, the fallback (first-of rule), a squad member is lost, a segment is entered, the zone line crossed. */
    | { tick: number; type: 'l3.handgun' | 'l3.attack' | 'l3.crossed' }
      | { tick: number; type: 'l3.surge'; count: number }
      | { tick: number; type: 'l3.wave'; wave: number; count: number }
      | { tick: number; type: 'l3.fallback'; cause: 'time' | 'turned' | 'inside'; squad: number[] }
      | { tick: number; type: 'l3.squad-lost'; id: number; cause: 'bite' | 'kill' | 'separated' }
      | { tick: number; type: 'l3.segment'; segment: number; squad: number }
      | { tick: number; type: 'l3.gunfire'; sourceId: number; position: { x: number; z: number } };
  }
}
