/** Owns the exact native clause coverage required to close this level's acceptance rows. */
import type { NativeRow } from '../evaluationPolicy';
export const nativeRows: NativeRow[] = [
  [
    89,
    'L9-06',
    [
      'six authored physical routes remain driveable',
      'three physical offroad stall and reverse recoveries',
      'reviewed world arrow absence and exact durability HUD',
    ].map(clause => ({ clause, policy: 'physical-wedge' })),
  ],
  [
    90,
    'L9-09',
    [
      'actual terrain GLB shared-edge heights',
      ...['road', 'countryside', 'dry-shortcut'].map(r => `${r} physical streaming residency and continuous input`),
    ].map(clause => ({ clause, policy: 'streaming-physical' })),
  ],
  [91, 'L9-01', [{ clause: 'physical carried start control and reviewed occupants', policy: 'real-input-webgl2' }]],
  [92, 'L9-08', [{ clause: 'actual crossing transaction into the following campaign level', policy: 'controlled-fixture' }]],
  [
    93,
    'L9-02',
    [
      { clause: 'actual admitted route group census and driven detour clearance', policy: 'controlled-physical' },
      ...['road', 'countryside', 'dry-shortcut'].map(route => ({
        clause: `${route} actual WASD detour around every group`,
        policy: 'real-input-detour',
      })),
    ],
  ],
  [
    94,
    'L9-04',
    [
      ...['shortcut durability billing per unique contact onset', 'stopped-surround attacks deal10 damage after at least0.6s windup'].map(
        clause => ({ clause, policy: 'controlled-fixture' }),
      ),
      ...['physical matched safe route retains more durability than shortcut', 'physical route contact and attack billing'].map(clause => ({
        clause,
        policy: 'real-input-webgl2',
      })),
    ],
  ],
  [
    120,
    'L9-03',
    ['road', 'countryside', 'dry-shortcut'].map(route => ({
      clause: `${route} full driving camera visibility`,
      policy: 'real-input-webgl2',
    })),
  ],
  [121, 'L9-05', [{ clause: 'physical zero-HP speed smoke and continued driving', policy: 'controlled-physical' }]],
  [
    122,
    'L9-07',
    [
      ...['canonical', 'zero'].map(mode => ({ clause: `${mode} crash once and wreck objective ordering`, policy: 'controlled-fixture' })),
      { clause: 'physical full and zero whole-body crash and objective ordering', policy: 'controlled-physical' },
    ],
  ],
];
