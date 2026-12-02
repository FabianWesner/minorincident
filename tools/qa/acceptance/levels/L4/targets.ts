/** Owns the level's absolute combat targets, extra windows, cohort roles and document fragments. */
import { combat, type TargetPolicy } from '../../targetPolicy';
export const holdTargets = {
  edges: { id: 'L4-05', min: 3, separationDeg: 60, maxGroup: 5, doc: ['≥ 3 street edges ≥ 60° apart', 'groups of 2–5'] },
  breach: {
    id: 'L4-06',
    levelSeconds: { min: 30, max: 60 },
    aliveAtBreach: 27,
    plazaAliveAfter45: 18,
    doc: ['~45 s (level clock, ±15 s)', '≥ 27 alive', '≥ 18 from +45 s'],
  },
} as const;
export const targets: TargetPolicy = {
  combat: combat({
    id: 'L4-07',
    level: 'L4',
    window: 'step/hold',
    firstAttackSeconds: 10,
    perMinute: 6,
    includeGroup: false,
    reachPercent: 90,
  }),
  extra: [],
  observed: [],
  docs: [
    { order: 4, id: holdTargets.edges.id, fragments: [...holdTargets.edges.doc] },
    { order: 5, id: holdTargets.breach.id, fragments: [...holdTargets.breach.doc] },
  ],
  roles: { opening: [{ prefix: 'war-0@', order: 2 }], reinforcement: [{ prefix: 'breach-', order: 2 }] },
};
