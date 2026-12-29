/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const lookTarget = { id: 'L5-05', window: 'step/look', perMinute: 3 } as const;
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L5-05',
    level: 'L5',
    window: 'step/look',
    passiveClock: 'l5-mia',
    firstAttackSeconds: 20,
    perMinute: lookTarget.perMinute,
    includeGroup: true,
    reachPercent: 90,
  }),
  extra: [],
  observed: [],
  docs: [],
  roles: { opening: [], reinforcement: [] },
};
declare module '../../targetPolicy' {
  interface PassiveClocks {
    'l5-mia': true;
  }
}
