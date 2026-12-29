/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L7-05',
    level: 'L7',
    window: 'step/corridor',
    firstAttackSeconds: 10,
    perMinute: 6,
    includeGroup: true,
    reachPercent: 90,
  }),
  extra: [],
  observed: [],
  docs: [],
  roles: { opening: [], reinforcement: [] },
};
