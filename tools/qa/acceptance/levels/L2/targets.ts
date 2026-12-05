/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const bridgeWindow = { row: 'L2-12', window: 'step/bridge', perMinute: 2, ceiling: 30, includeGroup: false, mode: 'skilled' } as const;
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L2-07',
    level: 'L2',
    window: 'phase/collapse',
    firstAttackSeconds: 15,
    perMinute: 4,
    includeGroup: false,
    reachPercent: 90,
  }),
  extra: [bridgeWindow],
  observed: ['phase/escape'],
  docs: [{ order: 0, id: 'L2-12', fragments: ['≥ 2/min, ≤ 30/min'] }],
  roles: { opening: [{ prefix: 'market-ambush', order: 0 }], reinforcement: [] },
};
