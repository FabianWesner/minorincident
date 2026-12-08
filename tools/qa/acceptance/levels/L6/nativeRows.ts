/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [1, 'G-10', [{ clause: 'moving approach collection for every pickup class', policy: 'controlled-fixture', level: 'L6' }]],
  [
    60,
    'L6-01',
    [
      ...['initial shelter occupant identities', 'initial shelter roster full health'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'actual carried shelter identities routines and stowed guns', policy: 'controlled-fixture' },
    ],
  ],
  [61, 'L6-06', [{ clause: 'six alternating entries and all admitted bodies on reachable tracks', policy: 'controlled-fixture' }]],
  [62, 'L6-11', [{ clause: 'ordinary complete and evade-only rescue outcome', policy: 'controlled-fixture' }]],
  [
    63,
    'L6-12',
    [
      { clause: 'result roster accounting', policy: 'complete' },
      { clause: 'drawn and solid Northgate caption framing and exact counts', policy: 'controlled-fixture' },
    ],
  ],
  [64, 'L6-14', [{ clause: 'measured underground contrast and brightest infected eyes matrix', policy: 'controlled-fixture' }]],
  [65, 'L6-02', [{ clause: 'actual headlamp approach persistence head-following beam and no new weapons', policy: 'controlled-fixture' }]],
  [66, 'L6-03', [{ clause: 'actual first breach bang clock and six shelter-floor arrivals', policy: 'controlled-fixture' }]],
  [
    67,
    'L6-04',
    [
      ...['second breach delay', 'second-wave admitted identities', 'second-wave source accesses'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'actual second breach arrivals power and abandon condition', policy: 'controlled-fixture' },
    ],
  ],
  [
    74,
    'L6-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      ...['l6.breach1', 'l6.breach2'].map(name => ({ clause: `stationary first attack after ${name}`, policy: 'stationary' })),
    ],
  ],
  [
    75,
    'L6-07',
    [
      'ordinary retreat route completion',
      'retreat player/group windups per minute',
      'mean actual HP lost during retreat over seeds 1–10',
      'mean attacks on followers per minute during retreat over seeds 1–10',
      'retreat concurrent infected cap',
    ].map(clause => ({ clause, policy: 'complete' })),
  ],
  [85, 'L6-13', [{ clause: 'ordinary fists-only route completion', policy: 'controlled-fixture' }]],
  [86, 'L6-10', [{ clause: 'native fixed-gate/platform marker trajectory', policy: 'controlled-fixture' }]],
  [
    87,
    'L6-08',
    [
      { clause: 'observed human follower pace versus phase group median', policy: 'complete' },
      { clause: 'all original follower settled speed and per-ID visible bars', policy: 'controlled-fixture' },
    ],
  ],
  [88, 'L6-09', [{ clause: 'actual gates width collision endurance refusal and persistent prompt', policy: 'controlled-fixture' }]],
];
