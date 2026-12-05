/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [4, 'G-24', [{ clause: 'production enemy-bar eligibility at interaction boundaries', policy: 'controlled-fixture', level: 'L8' }]],
  [
    109,
    'L8-04',
    [
      ...[
        'breach active-sim clock',
        'distinct tunnel outlets',
        'actual first packet per tunnel outlet',
        'first ordinary visible actor outlet start window',
        'actual tunnel outlet separation',
      ].map(clause => ({ clause, policy: 'complete' })),
      ...[0, 1, 2, 3].map(n => ({ clause: `tunnel${n} physical timed emergence and reviewed strip`, policy: 'physical-breach' })),
    ],
  ],
  [
    110,
    'L8-03',
    [
      { clause: 'actual calm local census and purposeful routines', policy: 'calm-population' },
      { clause: 'outside wall pursuit cannot cross or damage occupants', policy: 'calm-population' },
      { clause: 'reviewed physical calm activity clips', policy: 'real-input-calm' },
    ],
  ],
  [
    111,
    'L8-05',
    [
      'actual admitted Alphas over observed route',
      'concurrent cap',
      'unprotected local-threat victim class coverage',
      'all five same-ID species convert after actual bites',
    ].map(clause => ({ clause, policy: 'complete' })),
  ],
  [
    112,
    'L8-10',
    ['production zoo departure first frame within6s', 'actual physical departure APC identity durability and seats retained'].map(
      clause => ({ clause, policy: 'production-handover' }),
    ),
  ],
  [
    113,
    'L8-09',
    [
      { clause: 'every living native group identity seated', policy: 'complete' },
      ...[
        'actual complete passenger identity boarding and wait gate',
        'every outside waiting healthy survivor has production radar guidance',
        'actual departure APC is unarmed',
      ].map(clause => ({ clause, policy: 'boarding-sweep' })),
    ],
  ],
  [
    114,
    'L8-08',
    [
      ...['lion', 'gorilla', 'elephant', 'zebra', 'flamingo'].map(
        species => `reviewed original ${species} conversion and moving paired views`,
      ),
      'reviewed physical canopy night readability',
      'reviewed physical postbreach-canopy night readability',
    ].map(clause => ({ clause, policy: 'physical-animal' })),
  ],
  [
    115,
    'L8-07',
    ['native escape marker remains fixed at APC', 'two independent body-clear enclosure exits at2.5m width'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    116,
    'L8-06',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (phase clock)', policy: 'stationary' },
    ],
  ],
  [
    118,
    'L8-01',
    [
      ...['new weapon pickup census', 'observed route weapon pickup transactions'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'actual carried hand-over roster full health racks and selected weapon', policy: 'real-input-webgl2' },
    ],
  ],
  [
    119,
    'L8-02',
    [
      { clause: 'native calm marker and infected attack event state (HUD text requires browser)', policy: 'complete' },
      { clause: 'carried real-input 60-second opening objective and marker audit', policy: 'real-input-webgl2' },
    ],
  ],
];
