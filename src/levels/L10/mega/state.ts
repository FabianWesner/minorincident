import { tickFields } from '../../../core/ticks';
import type { PursuitOptions, MegaPursuitState } from './pursuitTypes';
import { megaAlpha } from '../../../data/megaAlpha';
export function initialPursuitState(world: { tick: number }, options: PursuitOptions, player: { x: number; z: number }): MegaPursuitState {
  return {
      tick: world.tick,
      id: 0,
      mode: 'dormant',
      introducedAt: -1,
      introduceTick: options.introduceTick === undefined ? world.tick + Math.round(megaAlpha.introduceS * 60) : options.introduceTick,
      x: 0,
      z: 0,
      hp: megaAlpha.hp,
      maxHp: megaAlpha.hp,
      target: { x: player.x, z: player.z },
      route: [],
      routeAt: -Infinity,
      passed: null,
      blocked: {},
      breach: null,
      stuck: { level: 0, since: -1, noPath: 0, goal: null },
      lastDamage: null,
      coarseM: 0,
    };
}

export const pursuitTicks = tickFields<MegaPursuitState>({
    tick: 'notTick',
    introducedAt: 'tick',
    introduceTick: 'tick',
    routeAt: 'tick',
    blocked: { values: 'tick' },
    breach: { obj: { until: 'tick' } },
    stuck: { obj: { since: 'tick', stall: { obj: { at: 'tick' } } } },
    lastDamage: { obj: { tick: 'tick' } },
    audio: { obj: { next: 'tick', step: 'tick' } },
  });
