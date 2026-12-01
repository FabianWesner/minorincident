/** Level 1's own story events on the shared bus (`LevelEventMap` in src/sim/missions/events.ts). */
import type { Vec2 } from '../../sim/outbreak/types';

/** The accident sequence, emitted by the story controller in this order and consumed by its FX and sound. */
export type L1AccidentEventName = 'l1.flicker' | 'l1.blast' | 'l1.ringing' | 'l1.smoke' | 'l1.screams' | 'l1.infectedExit';

declare module '../../sim/missions/events' {
  interface LevelEventMap {
    L1: {
      tick: number;
      type: L1AccidentEventName;
      /** Anchor or position the effect is centred on (lab-smoke-vent, lab-exit-window, ...). */
      anchor?: string;
      position?: Vec2;
    };
  }
}
