/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [
    21,
    'L2-01',
    ['calm combat and alarm/crew clocks', 'initial bench civilian identity census (seat geometry unreviewed)'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [22, 'L2-02', [{ clause: 'native no-axe completion (rack pixels remain open)', policy: 'controlled-fixture' }]],
  [
    23,
    'L2-03',
    ['native ride seating and timing', 'native seven-person seated roster and complete exit/control clocks'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    24,
    'L2-04',
    ['arrival/exit/doors event order', 'door forcing duration', 'nearest living infected before doors open'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [25, 'L2-05', ['prepared trapped civilian identities', 'first release after doors open'].map(clause => ({ clause, policy: 'complete' }))],
  [
    26,
    'L2-06',
    [
      { clause: 'native admitted ambush source counts and angular separation', policy: 'controlled-fixture' },
      ...['complete', 'stationary'].map(policy => ({ clause: 'maximum admitted ambush identity ledger before retry thinning', policy })),
    ],
  ],
  [
    27,
    'L2-07',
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
    28,
    'L2-09',
    ['mortal aggressive axe lesson death', 'uninterrupted protected aggressive live census at10/90s'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    29,
    'L2-10',
    ['axe single/roundhouse target selection', 'axe measured roundhouse displacement'].map(clause => ({
      clause,
      policy: 'controlled-fixture',
    })),
  ],
  [
    30,
    'L2-11',
    [
      'native ordinary-route bridge-start population and route singles',
      'native axe-route bridge-start escape-area census, groups, chase share and scattered singles',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [31, 'L2-13', [{ clause: 'native visible runner-to-calm pedestrian propagation', policy: 'controlled-fixture' }]],
  [
    32,
    'L2-08',
    [
      'idle snowball live infected census',
      'idle firefighter combat and turns',
      'idle every firefighter has no story immunity after doors open',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    33,
    'L2-12',
    ['competent bridge player attack rate', 'visible infected encountered per30m of actual bridge route'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [35, 'L2-14', [{ clause: 'maximum admitted Elm cluster identities before retry thinning', policy: 'complete' }]],
  [
    36,
    'L2-15',
    [
      { clause: 'prepared checkpoint officers', policy: 'complete' },
      { clause: 'prepared checkpoint civilians', policy: 'complete' },
      { clause: 'gate close and post-close infected crossings', policy: 'controlled-fixture' },
    ],
  ],
];
