/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const bridgeTarget = { id: 'L2-12', window: 'step/bridge', perMinute: { min: 2, max: 30 }, doc: ['≥ 2/min, ≤ 30/min'] } as const;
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
  extra: [],
  observed: ['phase/escape'],
  docs: [{ order: 0, id: bridgeTarget.id, fragments: [...bridgeTarget.doc] }],
  roles: { opening: [{ prefix: 'market-ambush', order: 0 }], reinforcement: [] },
};
