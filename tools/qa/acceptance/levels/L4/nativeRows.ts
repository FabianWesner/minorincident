/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [
    47,
    'L4-01',
    [
      ...['convoy vehicle identities', 'convoy duration'].map(clause => ({ clause, policy: 'complete' })),
      ...['courier control restored after actual convoy stop', 'full passenger bus parks inside the military perimeter'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
  [48, 'L4-15', [{ clause: 'actual military-wall capsule solidity and bounded isometric camera family', policy: 'controlled-fixture' }]],
  [49, 'L4-14', [{ clause: 'actual cellar-entry live damage and renderer scorch census', policy: 'controlled-fixture' }]],
  [50, 'L4-18', [{ clause: 'reviewed clean living plaza and readable battle courier', policy: 'real-input-webgl2' }]],
  [
    51,
    'L4-16',
    [
      { clause: 'uninterrupted standing bar interaction with E continuously false', policy: 'controlled-fixture' },
      ...[
        'actual cellar entrant roster',
        'decoded low-pass battle audible after barring',
        'actual same-basement campaign handover',
        'reviewed visible companion in cellar',
      ].map(clause => ({ clause, policy: 'real-input-webgl2' })),
    ],
  ],
  [
    68,
    'L4-06',
    ['first physical breach level clock', 'living infected at first breach', 'sustained plaza living minimum after +45 s'].map(clause => ({
      clause,
      policy: 'stationary',
    })),
  ],
  [69, 'L4-08', [{ clause: 'actual Alpha admission directions and line hits', policy: 'controlled-fixture' }]],
  [70, 'L4-03', [{ clause: 'actual MG pickup klaxon and attack start share simulation tick', policy: 'real-input-webgl2' }]],
  [71, 'L4-02', [{ clause: 'pre-pickup reception census routines separation and reviewed calm visuals', policy: 'real-input-webgl2' }]],
  [
    72,
    'L4-04',
    ['complete', 'stationary'].flatMap(policy =>
      [
        'soldiers at turn',
        'civilian census at turn excluding soldiers',
        'actual armed civilian share at turn',
        'every war tick observed from turn through line break',
        'war living infected plus reserved slots and pending turns',
        'war living character identity census',
      ].map(clause => ({ clause, policy })),
    ),
  ],
  [
    73,
    'L4-09',
    [
      ...[
        'line1 actual beat after first turn',
        'nests actual beat after first turn',
        'armor actual beat after first turn',
        'fallback after third line break',
      ].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'opening-fight has no gameplay camera takeover', policy: 'controlled-fixture' },
    ],
  ],
];
