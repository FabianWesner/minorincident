/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L8-06',
    level: 'L8',
    window: 'phase/breached',
    firstAttackSeconds: 20,
    perMinute: 4,
    includeGroup: true,
    reachPercent: 90,
  }),
  extra: [],
  observed: [],
  docs: [],
  roles: { opening: [{ prefix: 'tunnel-breach', order: 5 }], reinforcement: [{ prefix: 'tunnel-reinforcement', order: 3 }] },
};
