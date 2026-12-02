/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const targets: TargetPolicy = {
  combat: combat({ id: 'L10-11', level: 'L10', window: 'step/hold', perMinute: 8, includeGroup: false, reachPercent: 90 }),
  extra: [],
  observed: [],
  docs: [],
  roles: { opening: [{ prefix: 'dispersal-assault', order: 6 }], reinforcement: [] },
};
