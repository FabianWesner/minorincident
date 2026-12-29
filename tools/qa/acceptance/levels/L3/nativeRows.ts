/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [
    34,
    'L3-01',
    [
      { clause: 'actual handgun pickup clock', policy: 'complete' },
      ...['actual first handgun acquisition clock', 'handgun hits versus40 HP specimen'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
  [37, 'L3-05', []],
  [38, 'L3-14', [{ clause: 'actual army soldier identities', policy: 'complete' }]],
  [39, 'L3-15', []],
  [
    40,
    'L3-03',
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
    41,
    'L3-04',
    [
      'exact first-of fallback boundary and cause',
      'idle fallback deadline and officer identity/uniform',
      'controlled first-of fallback boundaries',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [42, 'L3-07', [{ clause: 'mortal segment1 officers land hits and player damage', policy: 'controlled-fixture' }]],
  [
    43,
    'L3-08',
    ['authored segment populations before admission/death relief', 'median live within30m by traversed segment and concurrent cap'].map(
      clause => ({ clause, policy: 'controlled-fixture' }),
    ),
  ],
  [44, 'L3-09', [{ clause: 'native admitted sprinter fraction', policy: 'controlled-fixture' }]],
  [
    45,
    'L3-10',
    [
      'native idle pressure schedule and offscreen source band',
      'native idle pressure actual admissions per full ten-second window',
      'native pressure queued admissions stop on advance',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    46,
    'L3-11',
    [
      { clause: 'competent player attack rate on checkpoint route', policy: 'complete' },
      ...['initial authored medkit entities by street', 'mortal newbie time below20percent HP'].map(clause => ({
        clause,
        policy: 'controlled-fixture',
      })),
    ],
  ],
];
