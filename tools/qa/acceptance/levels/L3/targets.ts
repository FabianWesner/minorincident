/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const checkpointTarget = {
  id: 'L3-11',
  perMinute: { min: 3, max: 40 },
  seeds: { of: 3, pass: 2 },
  doc: ['≥ 3/min, ≤ 40/min', '2 of 3 valid seeds'],
} as const;
export const streamTargets = {
  id: 'L3-02',
  streamSeconds: 18,
  visibleShareWithinTwoSeconds: 0.25,
  doc: ['streamed over 18 s', 'a quarter on screen within 2 s'],
} as const;
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L3-03',
    level: 'L3',
    window: 'step/defend',
    firstAttackSeconds: 10,
    perMinute: 4,
    includeGroup: false,
    reachPercent: 90,
  }),
  extra: [],
  observed: [],
  docs: [
    { order: 1, id: checkpointTarget.id, fragments: [...checkpointTarget.doc] },
    { order: 3, id: streamTargets.id, fragments: [...streamTargets.doc] },
  ],
  roles: {
    opening: [{ prefix: 'station-0', order: 1 }],
    reinforcement: [
      { prefix: 'station-1', order: 0 },
      { prefix: 'station-2', order: 1 },
    ],
  },
};
