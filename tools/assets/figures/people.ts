import { portrait } from './portrait';
import { cream, skin, dark, scarlet, ink, teal, gold, sides } from './swatches';
export { sides } from './swatches';
import { sculptHand } from './hands';
import { limbSections, Sculpt, type Point } from '../../../src/render/props/Sculpt';

export type RigPoints = Record<string, Point>;
import type {Costume} from '../../../src/render/characters/costumes';
export type {Costume} from '../../../src/render/characters/costumes';
function trousers(style: Costume, female: boolean) {
  if (style === 'lab') return female ? '#246f70' : '#aa845a';
  if (style === 'fire') return '#b67539';
  if (style === 'guard') return ink;
  if (style === 'polo') return '#bb9564';
  if (style === 'elder') return '#7a4937';
  if (style === 'dress') return '#d9474a';
  return '#395475';
}

function arms(s: Sculpt, rig: RigPoints, style: Costume, cloth: string, tint: number, jacket = false) {
  const hero = style === 'courier';
  const boots = style === 'guard' || style === 'fire';
  const long = jacket || style === 'lab' || style === 'elder' || style === 'hoodie' || style === 'fire';
  const n = Math.min(s.segments, hero ? 16 : 12);
  for (const [side, k] of sides) {
    const wrist = rig['hand' + side];
    s.joint = 'arm' + side;
    const arm = limbSections(s, rig[s.joint], rig['foreArm' + side], wrist, 'foreArm' + side, n);
    s.tint = long ? tint : -1;
    arm(jacket ? cream : long ? cloth : skin, [
      [0.42, 0.063],
      [0.64, 0.064, 0.06],
      [0.84, 0.056],
      [0.94, 0.055],
      [1, 0.058],
      [1.08, 0.058],
      [1.26, 0.06, 0.056],
      [1.49, 0.055, 0.051],
      [1.8, 0.043],
      [2.05, 0.039],
    ]);
    s.tint = tint;
    arm(cloth, [
      [-0.39, 0],
      [-0.33, 0.046],
      [-0.2, 0.069],
      [-0.04, 0.081],
      [0.16, 0.085, 0.083],
      [0.4, 0.081, 0.079],
      [0.54, 0.072],
      [0.6, 0.07],
    ]);
    s.tint = 0;
    arm(jacket ? scarlet : boots ? gold : cream, [
      [0.49, 0.074],
      [0.52, 0.079],
      [0.6, 0.078],
      [0.63, 0.073],
      [0.63, 0.063],
    ]);
    const cuff = hero ? 1.59 : 1.76;
    arm(jacket ? ink : hero ? teal : long ? cream : ink, [
      [cuff, 0.049],
      [cuff + 0.035, 0.055],
      [1.89, 0.051],
      [1.94, 0.047],
      [1.94, 0.039],
    ]);
    s.joint = 'hand' + side;
    const glove = style === 'fire' || style === 'lab';
    const palm = style === 'lab' ? '#2177be' : glove ? '#513736' : skin;
    s.tint = glove ? 0 : -1;
    if (hero) sculptHand(s, rig, side, k, skin);
    else {
      s.profile(
        palm,
        wrist,
        [
          [-0.104, 0.034, 0.018, 0.009, -k * 0.014],
          [-0.08, 0.051, 0.036, 0.008],
          [-0.056, 0.057, 0.044, 0.007, k * 0.006],
          [-0.03, 0.055, 0.044, 0.004],
          [0, 0.044, 0.041],
          [0.025, 0.03, 0.028],
        ],
        n,
      );
      for (let j = -1; j <= 1; j++) {
        const x = 0.009 + 0.034 * j,
          short = Math.abs(j) * 0.009;
        s.profile(
          palm,
          wrist,
          [
            [-0.123 + short, 0, 0, x, -0.022 * k],
            [-0.114 + short, 0.017, 0.023, x, -0.016 * k],
            [-0.096 + short, 0.02, 0.035, x, 0.002 * k],
            [-0.073, 0.021, 0.035, x, 0.008 * k],
            [-0.05, 0.014, 0.023, x, 0.009 * k],
          ],
          n > 9 ? 8 : 6,
        );
      }
      s.profile(
        palm,
        wrist,
        [
          [-0.069, 0, 0, 0.061, -k * 0.031],
          [-0.062, 0.017, 0.015, 0.061, -k * 0.028],
          [-0.042, 0.025, 0.023, 0.055, -k * 0.021],
          [-0.02, 0.023, 0.026, 0.038, -k * 0.012],
          [0, 0, 0, 0.025],
        ],
        n,
      );
    }
  }
}

function legs(s: Sculpt, rig: RigPoints, style: Costume, cloth: string, female: boolean, cargo = false) {
  const hero = style === 'courier';
  const shorts = (hero && !cargo) || style === 'dress';
  const boots = style === 'guard' || style === 'fire';
  const n = Math.min(s.segments, hero ? 16 : 12);
  for (const [side] of sides) {
    const ankle = rig['foot' + side];
    s.joint = 'leg' + side;
    const leg = limbSections(s, rig[s.joint], rig['shin' + side], ankle, 'shin' + side, n);
    const pants = cargo ? '#56534b' : trousers(style, female);
    if (shorts) {
      s.tint = style === 'dress' ? 1 : 0;
      const end = hero ? 0.57 : 0.31;
      leg(pants, [
        [-0.31, 0],
        [-0.22, 0.059],
        [-0.12, 0.081, 0.076],
        [0, 0.097, 0.092],
        [0.22, 0.097, 0.09],
        [end, 0.087, 0.084],
      ]);
      if (hero)
        leg('#6283ab', [
          [0.44, 0.088],
          [0.46, 0.095],
          [0.57, 0.093],
          [0.59, 0.087],
          [0.59, 0.068],
        ]);
      s.tint = -1;
      leg(skin, [
        [0.26, 0.079],
        [0.58, 0.074],
        [0.82, 0.063],
        [0.92, 0.063],
        [1, 0.066],
        [1.09, 0.063],
        [1.19, 0.058],
        [1.34, 0.062, 0.059],
        [1.53, 0.056],
        [1.78, 0.047],
      ]);
    } else {
      s.tint = boots || style === 'lab' ? 0 : -3;
      leg(pants, [
        [-0.36, 0],
        [-0.24, 0.078],
        [0, 0.104],
        [0.25, 0.104, 0.099],
        [0.55, 0.097, 0.091],
        [0.83, 0.084],
        [0.93, 0.082],
        [1, 0.084],
        [1.09, 0.081],
        [1.29, 0.083, 0.079],
        [1.63, 0.072],
        [1.8, 0.074],
        [1.87, 0.069],
        [1.88, 0.053],
      ]);
      if (style === 'lab')
        leg(cloth, [
          [-0.12, 0.093],
          [0.14, 0.109],
          [0.36, 0.104],
        ]);
    }
    s.tint = 0;
    if (shorts || boots) {
      const r = boots ? 0.078 : 0.061;
      leg(boots ? ink : cream, [
        [1.48, r - 0.006],
        [1.52, r + 0.003],
        [1.65, r],
        [1.92, r - 0.005],
        [2.1, r],
      ]);
      leg(boots ? gold : scarlet, [
        [1.55, r + 0.004],
        [1.63, r + 0.003],
      ]);
    }
    s.joint = 'foot' + side;
    shoe(s, ankle, style, boots, n);
  }
}

function shoe(s: Sculpt, ankle: Point, style: Costume, boots: boolean, n: number) {
  const hero = style === 'courier';
  const [x, h, z] = ankle;
  s.profile(
    boots ? dark : cream,
    [x + 0.049, 0, z],
    [
      [0, 0.106, 0.061],
      [0.007, 0.127, 0.078],
      [0.023, 0.137, 0.084],
      [0.049, 0.135, 0.083],
      [0.057, 0.123, 0.077],
    ],
    n + 4,
  );
  s.egg(
    boots
      ? '#493537'
      : hero || style === 'dress'
        ? scarlet
        : style === 'polo'
          ? teal
          : style === 'elder' || style === 'jogger'
            ? '#523439'
            : ink,
    [x + 0.027, h * 0.73, z],
    [0.119, h * 0.66, 0.082],
    10,
  );
  s.egg(boots ? dark : cream, [x + 0.115, 0.064, z], [0.076, 0.047, 0.078], 9);
  if (!boots && (hero || s.segments >= 10))
    for (let i = 0; i < 2; i++) s.egg(cream, [x + 0.066 - i * 0.026, h * (1.3 + i * 0.043), z], [0.012, 0.012, 0.047], 8);
}

function pack(s: Sculpt, h: number, casual: boolean) {
  for (const [, k] of sides) {
    // Webbing is broad over the shoulder and lies flat against the ribs.
    s.profile(
      ink,
      [0, h, 0],
      [
        [-0.246, 0.023, 0.014, -0.024, k * 0.148],
        [-0.21, 0.028, 0.017, 0.035, k * 0.15],
        [-0.149, 0.023, 0.022, 0.084, k * 0.122],
        [-0.079, 0.016, 0.025, 0.109, k * 0.106],
      ],
      10,
    );
    s.profile(
      teal,
      [0, h, 0],
      [
        [-0.119, 0.015, 0.024, 0.101, k * 0.103],
        [-0.066, 0.019, 0.028, 0.115, k * 0.105],
        [-0.008, 0.021, 0.03, 0.092, k * 0.111],
        [0.032, 0.036, 0.03, 0.07, k * 0.117],
        [0.056, 0.068, 0.03, 0.028, k * 0.12],
        [0.073, 0.097, 0.029, -0.018, k * 0.12],
        [0.083, 0.064, 0.022, -0.019, k * 0.12],
        [0.087, 0, 0, -0.019, k * 0.12],
      ],
      12,
    );
    s.box(gold, [0.109, h - 0.106, k * 0.104], [0.032, 0.03, 0.057], 0.009);
  }
  if (casual) return; // Field packs are fitted to this same harness in Blender.
  s.joint = 'backpackSocket';
  s.box('#004252', [-0.17, h - 0.116, 0], [0.193, 0.322, 0.33], 0.053);
  s.box(teal, [-0.19, h - 0.108, 0], [0.182, 0.292, 0.314], 0.045);
  s.box('#159896', [-0.26, h - 0.035, 0], [0.086, 0.17, 0.309], 0.031);
  s.box('#075861', [-0.273, h - 0.19, 0], [0.079, 0.112, 0.265], 0.027);
  s.box(gold, [-0.309, h - 0.133, 0], [0.011, 0.016, 0.24]);
  s.box('#c7772c', [-0.316, h - 0.15, 0.097], [0.017, 0.048, 0.022]);
  for (const [, k] of sides) {
    s.egg('#ff9434', [-0.308, h + 0.007, k * 0.041], [0.012, 0.034, 0.018], 7);
    s.box('#ed8430', [-0.173, h - 0.14, k * 0.17], [0.098, 0.127, 0.038], 0.014);
    s.box(gold, [-0.17, h - 0.117, k * 0.19], [0.08, 0.021, 0.01]);
  }
  s.egg('#ff9434', [-0.31, h - 0.036, 0], [0.017, 0.045, 0.066], 10);
  s.egg(cream, [-0.322, h - 0.05, 0], [0.012, 0.025, 0.045], 9);
  for (const [, k] of sides) s.egg(ink, [-0.33, h - 0.029, k * 0.027], [0.007, 0.008, 0.008], 6);
  s.egg(ink, [-0.334, h - 0.047, 0], [0.009, 0.008, 0.014], 6);
}

function details(s: Sculpt, style: Costume, h: number, waist: number, hem: number) {
  if (style === 'hoodie') {
    s.tint = 1;
    s.egg(fabrics[style], [-0.131, h, 0], [0.085, 0.105, 0.187]);
    s.tint = 0;
    for (const [, k] of sides) {
      s.profile(
        cream,
        [0, h, k * 0.052],
        [
          [-0.12, 0.009, 0.01, 0.118],
          [-0.064, 0.009, 0.011, 0.124],
          [0, 0.009, 0.011, 0.1],
          [0.023, 0.009, 0.01, 0.082],
        ],
        8,
      );
      s.egg(gold, [0.118, h - 0.12, k * 0.052], [0.012, 0.017, 0.012], 6);
    }
    s.box('#cf7631', [0.1, waist + 0.059, 0], [0.079, 0.095, 0.194], 0.034);
  }
  if (style === 'dress') {
    s.profile(
      cream,
      [0, hem, 0],
      [
        [0, 0.151, 0.27],
        [0.033, 0.147, 0.254],
      ],
    );
    s.profile(
      scarlet,
      [0, waist, 0],
      [
        [0.012, 0.136, 0.183],
        [0.058, 0.134, 0.178],
      ],
    );
    for (let i = 0; i < 10; i++) {
      const t = (i * Math.PI) / 5;
      s.egg(cream, [Math.cos(t) * 0.141, hem + 0.076, Math.sin(t) * 0.225], [0.021, 0.021, 0.021], 6);
    }
  }
  if (style === 'lab' || style === 'elder') {
    for (const [, k] of sides) {
      s.rod(ink, [0.05, h + 0.027, k * 0.093], [0.13, h - 0.11, k * 0.019], 0.025, 0.014);
      s.box(style === 'lab' ? '#b8d5d9' : '#cc9152', [style === 'lab' ? 0.139 : 0.095, waist, k * 0.091], [0.039, 0.086, 0.093], 0.016);
    }
    s.rod(style === 'lab' ? teal : gold, [0.122, h - 0.003, 0], [0.127, h - 0.082, 0], 0.018, 0.028);
  }
  if (style === 'fire') {
    s.profile(
      gold,
      [0, h, 0],
      [
        [-0.14, 0.14, 0.187],
        [-0.107, 0.143, 0.191],
      ],
    );
    for (const [, k] of sides) s.rod('#9f3917', [-0.089, h, k * 0.101], [-0.116, waist + 0.03, k * 0.085], 0.027);
  }
}

const fabrics: Record<Costume, string> = {
  courier: '#f24522',
  clerk: '#fff3d3',
  guard: '#293e57',
  lab: '#ecfaf8',
  fire: '#b1743a',
  dress: '#f77967',
  jogger: '#9674ce',
  elder: '#963751',
  polo: '#2787a6',
  hoodie: '#f6ab3f',
};
export function person(rig: RigPoints, style: Costume, female: boolean, detail: number, casual = false) {
  const s = new Sculpt(detail);
  const cloth = casual ? (female ? '#fff1de' : '#cc2a39') : fabrics[style],
    h = rig.armR[1],
    waist = rig.hip[1],
    formal = style === 'lab' || style === 'fire' || style === 'guard' || style === 'clerk';
  const tint = formal || style === 'courier' ? 0 : 1;
  s.joint = 'hip';
  s.tint = style === 'courier' || formal ? 0 : -3;
  // A guard's shoulders are 65 cm apart, compared with 36 cm for the
  // hooded resident. Fit the jacket to both the hip and shoulder pivots.
  const width = style === 'courier' ? 0 : Math.max(0, rig.armR[2] - 0.192);
  const hip = style === 'courier' ? 0 : Math.max(0, rig.legR[2] - 0.112);
  if (style === 'courier') s.egg(casual && !female ? '#504d49' : '#304564', [0, waist - 0.014, 0], [0.126, 0.117, 0.173], 12);
  else {
    const width = 0.191 + hip;
    if (style === 'dress') s.tint = 1;
    s.profile(
      trousers(style, female),
      [0, waist, 0],
      [
        [-0.114, 0.074, width * 0.715],
        [-0.072, 0.117, width * 1.022],
        [0.001, 0.129, width],
        [0.033, 0.118, width * 0.852],
      ],
      12,
    );
    if (!formal && style !== 'dress') {
      s.tint = 0;
      s.profile(
        '#64392b',
        [0, waist, 0],
        [
          [-0.022, 0.142, width],
          [0.011, 0.14, width],
        ],
        12,
      );
      s.box(gold, [0.141, waist - 0.007, 0], [0.014, 0.039, 0.063]);
    }
  }
  s.tint = 0;
  s.joint = 'torso';
  s.tint = -1;
  s.rod(skin, [0, h - 0.06, 0], [0, rig.head[1] + 0.074, 0], 0.079, 0.07);
  s.tint = tint;
  const hem = style === 'dress' ? waist - 0.177 : style === 'lab' ? waist - 0.138 : waist - 0.015;
  s.profile(
    cloth,
    [0, 0, 0],
    [
      [
        hem,
        style === 'lab' ? 0.171 : style === 'courier' ? 0.136 : 0.142,
        hem < waist - 0.1 ? 0.263 + hip : style === 'courier' ? 0.193 : 0.169 + hip,
      ],
      [waist + 0.03, style === 'lab' ? 0.158 : 0.132, (style === 'lab' ? 0.239 : 0.168) + hip],
      [waist + 0.101, 0.112, 0.152 + 0.58 * width],
      [h - 0.066, 0.13, 0.184 + width],
      [h, 0.106, 0.166 + width],
      [h + 0.049, 0.065, 0.099 + 0.46 * width],
    ],
    detail,
  );
  s.tint = 0;
  const trim = casual && female ? '#a92a32' : style === 'fire' ? gold : style === 'lab' ? teal : cream;
  s.profile(
    trim,
    [0, h, 0],
    [
      [0.006, 0.091, 0.107],
      [0.019, 0.099, 0.11],
      [0.041, 0.088, 0.101],
      [0.048, 0.076, 0.083],
    ],
    detail + 4,
  );
  if (style === 'polo' || (style === 'courier' && !casual) || formal) {
    s.egg(trim, [0.119, h - 0.039, 0], [0.012, 0.013, 0.013], 9);
    s.egg(trim, [0.127, h - 0.079, 0], [0.011, 0.012, 0.012], 9);
  }
  if (formal && style !== 'clerk') {
    s.box('#21516a', [0.122, h - 0.099, -0.084], [0.029, 0.084, 0.069], 0.007);
    s.box(cream, [0.139, h - 0.106, -0.084], [0.012, 0.054, 0.052]);
    s.box(gold, [0.145, h - 0.089, -0.084], [0.01, 0.012, 0.036]);
  }
  if (style === 'fire' || style === 'guard') {
    s.rod(style === 'fire' ? gold : ink, [0, waist + 0.015, 0], [0, waist + 0.056, 0], 0.175, 0.175, 12);
  }
  details(s, style, h, waist, hem);
  if (style === 'courier') pack(s, h, casual);
  portrait(s, rig, style, female, casual);
  if (style === 'dress' || style === 'elder') arms(s, rig, style, cream, 0);
  else arms(s, rig, style, casual && female ? scarlet : cloth, tint, casual && !female);
  legs(s, rig, style, cloth, female, casual && !female);
  return s;
}
