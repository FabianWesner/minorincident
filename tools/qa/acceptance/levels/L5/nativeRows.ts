/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [52, 'L5-02', [{ clause: 'actual opening objective silence allied-fire and moving-vehicle clocks', policy: 'controlled-fixture' }]],
  [53, 'L5-03', [{ clause: 'actual initial infected positions accepted cohorts and all street bands', policy: 'controlled-fixture' }]],
  [
    54,
    'L5-14',
    [
      { clause: 'sun intensity state multiplier at metro/end', policy: 'complete' },
      { clause: 'reviewed four exact matched L4 L5 camera pairs', policy: 'controlled-fixture' },
    ],
  ],
  [55, 'L5-13', [{ clause: 'zero-survivor ordinary route and rescued result', policy: 'controlled-fixture' }]],
  [56, 'L5-11', [{ clause: 'reviewed heroine colour in fog and bus hiding-place readability', policy: 'real-input-webgl2' }]],
  [
    57,
    'L5-05',
    [
      ...['complete', 'stationary'].flatMap(policy =>
        [
          'combat hard rule on actual player windups',
          policy === 'complete' ? 'mean player/group attack starts per minute' : 'real player/group windups per minute',
          'minimum bounded-path reachable share within30m (path≤2.5×direct)',
        ].map(clause => ({ clause, policy })),
      ),
      { clause: 'stationary first real player attack (Mia-found clock)', policy: 'stationary' },
      { clause: 'competent route visible infected encounters per40m', policy: 'complete' },
    ],
  ],
  [
    58,
    'L5-01',
    [
      'authored shotgun start distance and moving approach pickup',
      'one close shotgun shell incapacitates60HP regular',
      'two close shotgun shells incapacitate300HP Alpha within0.6s',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [59, 'L5-04', [{ clause: 'living Alphas have body-clear routes after actual cellar exit', policy: 'controlled-fixture' }]],
];
