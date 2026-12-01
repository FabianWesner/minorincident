/** Level 6's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
export {};

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L6:
      | { tick: number; type: 'l6.breach1' | 'l6.breach2' | 'l6.abandon' | 'l6.exit' }
      | { tick: number; type: 'l6.straggler' | 'l6.collected' | 'l6.rejoined' | 'l6.gate-closed'; id: number }
      | { tick: number; type: 'l6.bang'; breach: number; position: { x: number; z: number } }
      | { tick: number; type: 'l6.hatch-broken'; door: number };
  }
}
