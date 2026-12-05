/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [3, 'G-12', [{ clause: '35-follower production eligibility and cap', policy: 'controlled-fixture', level: 'L7' }]],
  [
    76,
    'L7-01',
    [
      { clause: 'native launcher horizontal distance from night-exit checkpoint', policy: 'complete' },
      ...['physical launcher approach pickup and first rocket frame gate', 'reviewed actual launcher first-rocket captures'].map(
        clause => ({ clause, policy: 'physical-pickup' }),
      ),
    ],
  ],
  [
    77,
    'L7-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (phase clock)', policy: 'stationary' },
      { clause: 'three road-connected arrival directions within five seconds per street fight', policy: 'direction-trace' },
    ],
  ],
  [
    78,
    'L7-08',
    [
      'initial admitted final horde census with canonical control',
      'physical rocket-cleared disc used by living carried human',
      'reviewed physical corridor strips',
    ].map(clause => ({ clause, policy: 'physical-corridor' })),
  ],
  [
    80,
    'L7-06',
    ['physical Harbor and Lakeshore corridor routes with current bounds sweep', 'screenshot-only wrong-turn and route-clarity review'].map(
      clause => ({ clause, policy: 'physical-routes' }),
    ),
  ],
  [
    81,
    'L7-11',
    ['continuous physical departure duration and bus displacement', 'reviewed complete cinematic visual strip'].map(clause => ({
      clause,
      policy: 'physical-departure',
    })),
  ],
  [
    82,
    'L7-12',
    ['physical rocket and horde player contrast matrix', 'reviewed ruined-city and Alpha motion frames'].map(clause => ({
      clause,
      policy: 'physical-readability',
    })),
  ],
  [
    83,
    'L7-03',
    [
      'physical rocket cadence and overlapping flight',
      'clicked empty-ground impact',
      'one physical rocket kills24-body three-metre cohort',
      'three-metre movement gap in controlled cohort',
      'reviewed night rockets blood and pointblank impact peak',
      'physical rocket first-hit detonation',
      'physical rocket catalog max-range detonation',
    ].map(clause => ({ clause, policy: 'real-input-webgl2' })),
  ],
  [
    84,
    'L7-04',
    ['actual resident and later regular admissions', 'actual resident and later Alpha admissions', 'concurrent cap'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    108,
    'L7-10',
    [
      { clause: 'every living roster identity boarded', policy: 'complete' },
      ...[
        'actual passenger door-entry spacing',
        'living infected remaining when boarding has finished',
        'offscreen stalled boarding recovery after20s',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
    ],
  ],
  [
    117,
    'L7-07',
    ['corridor marker identity changes', 'every corridor HUD counter matches independent live roster census'].map(clause => ({
      clause,
      policy: 'complete',
    })),
  ],
  [
    123,
    'L7-02',
    ['selectable story weapons after native launcher pickup', 'actual previous campaign hand-over identities, full-health formation and arsenal'].map(
      clause => ({ clause, policy: 'complete' }),
    ),
  ],
];
