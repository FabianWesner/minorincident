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
    // PO 2026-12-16: the hold is gone; the first run (to the cellar key) is the opening fight.
    window: 'step/key',
    firstAttackSeconds: 10,
    perMinute: 6,
    includeGroup: false,
    reachPercent: 90,
  }),
  // The later runs keep real pressure (PO 2026-12-16: "when I walk to the cellar, there are zero zombies").
  extra: [
    { window: 'step/siren', perMinute: 4, includeGroup: false, row: 'L4-07', mode: 'skilled' },
    { window: 'step/hide', perMinute: 3, includeGroup: false, row: 'L4-13', mode: 'skilled' },
  ],
  observed: [],
  docs: [
    { order: 4, id: holdTargets.edges.id, fragments: [...holdTargets.edges.doc] },
    { order: 5, id: holdTargets.breach.id, fragments: [...holdTargets.breach.doc] },
  ],
  roles: { opening: [{ prefix: 'war-0@', order: 2 }], reinforcement: [{ prefix: 'breach-', order: 2 }] },
};
