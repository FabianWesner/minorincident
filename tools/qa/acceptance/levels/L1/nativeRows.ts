/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [2.1, 'G-11', [{ clause: 'pickup remains removed for 120 ticks after transaction', policy: 'controlled-fixture', level: 'L1' }]],
  [7, 'L1-01', ['native mission graph completion', 'mission deadline and initial weapons'].map(clause => ({ clause, policy: 'complete' }))],
  [8, 'L1-02', ['initial civilian entity census', 'morning infected/combat census'].map(clause => ({ clause, policy: 'complete' }))],
  [9, 'L1-03', []],
  [10, 'L1-04', []],
  [11, 'L1-06', [{ clause: 'observed front-door crossing order and departure headings', policy: 'controlled-fixture' }]],
  [
    12,
    'L1-07',
    [
      'remote idle initial five infected',
      'remote idle living infected at120s',
      'remote idle living infected at240s',
      'remote idle every additional turn follows a bite',
      'remote observer remains undisturbed',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    13,
    'L1-08',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['stationary first real player attack (phase clock)'].map(clause => ({ clause, policy: 'stationary' })),
    ],
  ],
  [
    14,
    'L1-09',
    ['production L1 tier run-speed bounds', 'equal-tier spawn share faster than4.5m/s'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [15, 'L1-12', []],
  [16, 'L1-11', []],
  [17, 'L1-10', []],
  [
    18,
    'L1-13',
    [
      'weapon.fists hits to incapacitate native regular',
      'weapon.bat hits to incapacitate native regular',
      'ordinary first bat acquisition at garage',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [19, 'L1-15', []],
  [20, 'L1-14', [{ clause: 'admitted garage refuge residents', policy: 'complete' }]],
];
