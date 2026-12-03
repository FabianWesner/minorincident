/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L1-08',
    level: 'L1',
    window: 'phase/spread',
    firstAttackSeconds: 20,
    perMinute: 3,
    includeGroup: false,
    reachPercent: 90,
  }),
  extra: [],
  observed: [],
  docs: [],
  roles: { opening: [], reinforcement: [] },
};
