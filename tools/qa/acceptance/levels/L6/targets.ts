/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const retreatTarget = {
  id: 'L6-07',
  window: 'step/retreat',
  firstAttackSeconds: 75,
  playerPerMinute: 1.5,
  followerPerMinute: 2,
  damageHp: 5,
  concurrentCap: 33,
  doc: ['mean player ≥ 1.5/min over seeds 1–10, first ≤ 75 s', 'mean followers ≥ 2/min over seeds 1–10', 'mean ≥ 5 HP lost over seeds 1–10', 'concurrent infected ≤ 33'],
} as const;
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L6-05',
    level: 'L6',
    window: 'step/stop',
    firstAttackSeconds: 15,
    perMinute: 4,
    includeGroup: false,
    reachPercent: 95,
  }),
  extra: [{ window: 'step/retreat', perMinute: 4, includeGroup: true, row: 'L6-07' }],
  observed: ['phase/retreat'],
  docs: [{ order: 2, id: retreatTarget.id, fragments: [...retreatTarget.doc] }],
  roles: {
    opening: [
      { prefix: 'l6.breach1', order: 3 },
      { prefix: 'l6.breach2', order: 4 },
    ],
    reinforcement: [{ prefix: 'hatch-reopen-', order: 4 }],
  },
};
