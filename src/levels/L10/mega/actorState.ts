import { tickFields } from '../../../core/ticks';
import type { EntitySnapshot } from '../../../sim/world/types';

/** L10's persistent pursuit fields; the existing actor snapshot keeps their serialized names. */
declare module '../../../sim/ai/types' {
  interface InfectedState {
    pursuit?: true;
    proximityNotice?: { id: number; until: number };
    megaStaggerReady?: number;
    pipeBombReady?: number;
    megaRocketIds?: number[];
    megaPhase?: 1 | 2 | 3;
    megaWeakTicks?: number;
  }
}

export const l10EntityTicks = tickFields<EntitySnapshot>({
  infected: { obj: {
    proximityNotice: { obj: { until: 'tick' } },
    megaStaggerReady: 'tick',
    pipeBombReady: 'tick',
  } },
});
