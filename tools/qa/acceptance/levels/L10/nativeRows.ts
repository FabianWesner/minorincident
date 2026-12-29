/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [
    0,
    'L10-14',
    [
      'continuous physical epilogue control and final camera pullback',
      'actual cure front recovery immunity and all species fixture',
      'reviewed actual mist title credits and menu sequence',
    ].map(clause => ({ clause, policy: 'physical-epilogue' })),
  ],
  [
    79,
    'L10-08',
    [
      'physical five-region road framing matrix',
      'production road and finale maximal zoom clamp',
      'reviewed night road verges clothing and natural ground-slam telegraph',
    ].map(clause => ({ clause, policy: 'physical-framing' })),
  ],
  [
    95,
    'L10-10',
    [
      { clause: 'actual eligible charge ticks and increments', policy: 'complete' },
      ...[
        'charge inside/outside/dead/resume boundary and pause instruction',
        'minigun rounds and heat per full-speed second',
        'minigun overheat lock',
        'minigun unlock threshold',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
    ],
  ],
  [
    96,
    'L10-13',
    [
      { clause: 'release transaction observed prerequisites', policy: 'complete' },
      { clause: 'release predicate missing-prerequisite matrix', policy: 'controlled-fixture' },
    ],
  ],
  [
    97,
    'L10-01',
    [
      ...['first-minute regular infected peak', 'first-minute dog peak', 'first-minute ordinary Alpha peak'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'reviewed wreck corn farms and livestock', policy: 'real-input-webgl2' },
    ],
  ],
  [
    98,
    'L10-02',
    [
      ...['Mega first widest-frame sighting', 'distinct route sections with close Mega encounters'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'physical gap escape and pre-finale immunity', policy: 'controlled-fixture' },
      { clause: 'Mega world bar hidden before cure installation', policy: 'controlled-fixture' },
      { clause: 'reviewed Mega health bar hidden before cure installation', policy: 'real-input-webgl2' },
    ],
  ],
  [
    99,
    'L10-03',
    [
      ...['native story route reaches credits', 'route duration near fifteen-minute target'].map(clause => ({
        clause,
        policy: 'complete',
      })),
      { clause: 'reviewed ordered place-specific story regions', policy: 'real-input-webgl2' },
    ],
  ],
  [
    100,
    'L10-04',
    [
      ...[
        'ordinary route concurrent bound',
        'infected move before first widest-frame entry',
        'longest gap between encounters on the complete route',
      ].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'observed quiet stretches and authored scare cadence', policy: 'complete' },
    ],
  ],
  [
    101,
    'L10-05',
    [
      'crash-site machete is a visible, walkable one-time pickup within ~6 m of the unarmed start',
      'inventory alone does not release enemies at the crash start',
      'inventory alone does not change admissions at pickup locations',
      'five retained approach pickups and story-only objectives',
      'inventory alone cannot release enemies',
    ].map(clause => ({ clause, policy: 'controlled-fixture' })),
  ],
  [
    102,
    'L10-06',
    [
      ...[
        'native dog speed ratio',
        'actual dog hit damage/reach',
        'actual dog telegraph duration',
        'dog cooldown between hit and next windup',
      ].map(clause => ({ clause, policy: 'controlled-fixture' })),
      ...[0.5, 1.5].map(zoom => ({
        clause: `reviewed living infected dog distinct from corgi at zoom${zoom}`,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    103,
    'L10-07',
    [
      { clause: 'continuous Mega maximum step', policy: 'complete' },
      { clause: 'body clearance and longer gap detours', policy: 'controlled-fixture' },
      ...['reviewed real-position pulsing red Mega dot', 'actual paired audio gains increase at closer distance'].map(clause => ({
        clause,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    104,
    'L10-09',
    [
      { clause: 'safe indoor cast and exact continuity dialogue', policy: 'controlled-fixture' },
      { clause: 'reviewed hangar enclosure cast and props', policy: 'real-input-webgl2' },
      { clause: 'natural hangar handoff restores full selectable arsenal', policy: 'complete' },
      { clause: 'canister slot movement and checkpoint restoration', policy: 'controlled-fixture' },
    ],
  ],
  [
    105,
    'L10-11',
    [
      ...['hold player windups per minute', 'hold bounded-path reachable share'].map(clause => ({ clause, policy: 'complete' })),
      { clause: 'bounded final assault crowd peak', policy: 'stationary' },
      { clause: 'reinforcements continue after charging', policy: 'controlled-fixture' },
    ],
  ],
  [
    106,
    'L10-12',
    [
      { clause: 'Mega world bar shown after cure installation', policy: 'controlled-fixture' },
      { clause: 'reviewed Mega health bar shown after cure installation', policy: 'real-input-webgl2' },
    ],
  ],
  [
    107,
    'L10-15',
    [
      'cure-crash',
      'cure-residential',
      'cure-industrial',
      'cure-military',
      'cure-research-entry',
      'cure-research',
      'cure-corridor',
      'cure-complex',
      'cure-disperse-ready',
    ].flatMap(checkpoint => [
      { clause: `mortal regional checkpoint ${checkpoint} (cure/boss comparison still partial)`, policy: 'checkpoint-death-fixture' },
      { clause: `cure and boss HP/death snapshot at ${checkpoint}`, policy: 'checkpoint-death-fixture' },
    ]),
  ],
];
