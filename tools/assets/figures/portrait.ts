import { Quaternion, Vector3 } from 'three';
import type { Point, Sculpt } from '../../../src/render/props/Sculpt';
import type { Costume, RigPoints } from './people';
import { cream, skin, rouge, brown, dark, scarlet, ink, teal, gold, sides } from './swatches';
const axisZ = new Vector3(0, 0, 1);
const pitch = (angle: number) => new Quaternion().setFromAxisAngle(axisZ, angle);

function smile(s: Sculpt, x: number, y: number, hero: boolean, across: Quaternion) {
  // One shared centre ring keeps the smile continuous even when
  // the two corner bones rotate in opposite directions.
  if (hero) s.joint = 'smileR';
  else s.tint = -22;
  const start = s.bones.length;
  s.profile(
    dark,
    [x + 0.192, y - 0.096, 0],
    [
      [-0.047, 0, 0, -0.012, -0.021],
      [-0.044, 0.004, 0.004, -0.01, -0.017],
      [-0.038, 0.005, 0.0055, -0.007, -0.011],
      [-0.026, 0.005, 0.006, -0.003, -0.0045],
      [-0.012, 0.005, 0.0063, -0.0007, -0.001],
      [0, 0.005, 0.0065],
      [0.012, 0.005, 0.0063, -0.0007, -0.001],
      [0.026, 0.005, 0.006, -0.003, -0.0045],
      [0.038, 0.005, 0.0055, -0.007, -0.011],
      [0.044, 0.004, 0.004, -0.01, -0.017],
      [0.047, 0, 0, -0.012, -0.021],
    ],
    7,
    across,
  );
  if (hero) s.bones.fill('smileL', start, start + 1 + 4 * 7);
}

function ponytail(s: Sculpt, x: number, y: number, hair: string) {
  s.joint = 'pony1';
  s.egg(hair, [x - 0.223, y + 0.129, 0], [0.103, 0.106, 0.111]);
  s.tint = -21;
  s.egg(scarlet, [x - 0.243, y + 0.126, 0], [0.063, 0.104, 0.111]);
  s.tint = -2;
  s.joint = 'pony3';
  for (let i = -1; i <= 1; i++) {
    const lift = Math.abs(i) * 0.048;
    s.profile(
      i ? '#5f3024' : '#743a26',
      [x - 0.302, y + 0.142 + lift, i * 0.052],
      [
        [-0.24, 0, 0, -0.194],
        [-0.222, 0.027, 0.017, -0.167],
        [-0.177, 0.057, 0.039, -0.128],
        [-0.111, 0.077, 0.058, -0.081],
        [-0.047, 0.09, 0.065, -0.05],
        [0.009, 0.098, 0.064, -0.027],
        [0.05, 0.083, 0.052, -0.02],
        [0.081, 0.053, 0.035, -0.015],
        [0.096, 0, 0, -0.007],
      ],
      s.segments,
    );
  }
}

function temples(s: Sculpt, x: number, y: number, hair: string, grey: boolean, fringe: boolean) {
  s.tint = -21;
  for (const [, k] of sides) {
    s.profile(
      hair,
      [x, y, k * 0.184],
      [
        [-0.094, 0, 0, 0.012, k * 0.021],
        [-0.082, 0.019, 0.013, 0.03, k * 0.018],
        [-0.065, 0.037, 0.021, 0.042, k * 0.015],
        [-0.046, 0.049, 0.028, 0.053, k * 0.009],
        [0.02, 0.061, 0.036, 0.048, k * 0.004],
        [0.072, 0.069, 0.043, 0.044],
        [0.119, 0.046, 0.027, 0.047],
      ],
      s.segments,
    );
    s.profile(
      grey ? hair : '#693326',
      [x, y, k * 0.156],
      [
        [-0.057, 0, 0, 0.073, k * 0.042],
        [-0.045, 0.02, 0.014, 0.089, k * 0.03],
        [-0.019, 0.031, 0.024, 0.11, k * 0.021],
        [0.033, 0.039, 0.033, 0.127],
        [0.078, 0.044, 0.042, 0.134, -k * 0.018],
        [0.113, 0.036, 0.036, 0.139, -k * 0.033],
      ],
      s.segments,
    );
  }
  if (fringe) {
    // A swept fringe under the high side of the bill.
    s.profile(
      '#743a2a',
      [x, y, 0],
      [
        [0.048, 0, 0, 0.166, -0.124],
        [0.058, 0.014, 0.025, 0.165, -0.111],
        [0.081, 0.022, 0.049, 0.174, -0.086],
        [0.109, 0.021, 0.063, 0.172, -0.055],
        [0.142, 0, 0, 0.164, -0.025],
      ],
      s.segments,
    );
  }
}

/** A chestnut fringe, eyebrow arcs, glossy inset irises and a smile. Eye and
 * iris islands ride the living blink and gaze joints on the courier. */
export function portrait(s: Sculpt, rig: RigPoints, style: Costume, female: boolean, casual = false) {
  const hero = style === 'courier',
    grey = style === 'elder';
  const y = hero ? rig.eyeR[1] : rig.head[1] + 0.135;
  const x = hero ? rig.eyeR[0] - 0.18 : rig.head[0];
  const hair = grey ? '#b4a094' : brown;
  s.joint = 'head';
  s.tint = -1;
  s.profile(
    skin,
    [x, y, 0],
    [
      [-0.176, 0.058, 0.055, 0.064],
      [-0.148, 0.133, 0.128, 0.037],
      [-0.096, 0.172, 0.181, 0.016],
      [-0.037, 0.187, 0.198, 0.008],
      [0.06, 0.191, 0.205],
      [0.133, 0.164, 0.179],
      [0.2, 0.083, 0.108],
    ],
    s.segments + 4,
  );
  s.egg(skin, [x + 0.194, y - 0.045, 0], [0.021, 0.021, 0.02], 8);
  for (const [side, k] of sides) {
    s.joint = 'head';
    s.tint = -1;
    s.egg(skin, [x + 0.002, y - 0.04, 0.195 * k], [0.047, 0.061, 0.034], 8);
    s.tint = 0;
    s.egg(rouge, [x + 0.034, y - 0.04, 0.209 * k], [0.019, 0.033, 0.016], 7);
    if (female) s.egg(gold, [x + 0.031, y - 0.087, k * 0.215], [0.015, 0.018, 0.015], 7);
    const z = k * 0.085;
    if (hero) {
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.654 * k);
      s.egg('#f69565', [x + 0.151, y - 0.056, k * 0.114], [0.007, 0.011, 0.021], 10, turn);
      if (female && s.segments >= 12) {
        for (const [a, b, c] of [
          [0.167, -0.055, 0.099],
          [0.16, -0.059, 0.11],
          [0.152, -0.052, 0.122],
        ]) {
          s.egg('#b35137', [x + a, y + b, k * c], [0.0036, 0.0036, 0.0036], 6);
        }
      }
    }
    const across = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (k * Math.PI) / 2);
    if (k === 1) smile(s, x, y, hero, across);
    s.tint = 0;
    if (hero) s.joint = 'brow' + side;
    s.profile(
      hair,
      [x, y, 0],
      [
        [0.044, 0, 0, 0.188, -k * 0.057],
        [0.049, 0.008, 0.008, 0.187, -k * 0.059],
        [0.069, 0.011, 0.011, 0.182, -k * 0.069],
        [0.088, 0.011, 0.011, 0.174, -k * 0.073],
        [0.107, 0.009, 0.009, 0.163, -k * 0.07],
        [0.128, 0.005, 0.005, 0.148, -k * 0.06],
        [0.135, 0, 0, 0.142, -k * 0.054],
      ],
      8,
      across,
    );
    s.joint = hero ? 'eye' + side : 'head';
    if (!hero) s.tint = -25;
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.36 * k);
    s.egg(dark, [x + 0.172, y + 0.004, z], [0.018, 0.051, 0.048], hero ? 16 : 12, turn);
    s.egg(cream, [x + 0.175, y - 0.002, z], [0.018, 0.045, 0.045], hero ? 16 : 10, turn);
    if (female) s.rod(dark, [x + 0.16, y + 0.022, k * 0.117], [x + 0.148, y + 0.041, k * 0.147], 0.012, 0.002);
    s.joint = hero ? 'iris' + side : 'head';
    s.tint = 2;
    s.egg('#6b3020', [x + 0.185, y, z], [0.014, 0.042, 0.032], hero ? 16 : 10, turn);
    s.egg('#211322', [x + 0.191, y + 0.009, z], [0.011, 0.031, 0.025], hero ? 14 : 9, turn);
    s.tint = hero ? 0 : -25;
    s.egg('#ffffff', [x + 0.201, y + 0.021, z + 0.009], [0.009, 0.012, 0.011], 10);
    s.egg('#ffce8c', [x + 0.195, y - 0.019, z - 0.006], [0.006, 0.006, 0.009], 6);
  }
  if (hero) {
    // Recessed at rest. The jaw joint brings the inner lip and tongue
    // forward while the smile corners draw in on either side.
    s.joint = 'mouth';
    s.egg('#56212e', [x + 0.157, y - 0.095, 0], [0.008, 0.031, 0.047], 14);
    s.egg('#281625', [x + 0.16, y - 0.094, 0], [0.008, 0.027, 0.043], 12);
    s.egg('#eb7971', [x + 0.165, y - 0.108, 0], [0.005, 0.009, 0.028], 10);
    s.egg('#fff3cb', [x + 0.165, y - 0.079, 0], [0.005, 0.006, 0.029], 10);
    s.joint = 'head';
  } else {
    s.tint = -23;
    s.egg('#341828', [x + 0.154, y - 0.096, 0], [0.01, 0.043, 0.053], 10);
    s.egg('#ef7975', [x + 0.161, y - 0.116, 0], [0.006, 0.012, 0.033], 8);
    s.egg(cream, [x + 0.16, y - 0.075, 0], [0.007, 0.009, 0.036], 8);
    s.tint = 0;
  }
  hairStyle(s, x, y, style, female, casual);
}

function hairStyle(s: Sculpt, x: number, y: number, style: Costume, female: boolean, casual = false) {
  const grey = style === 'elder',
    hero = style === 'courier',
    hair = grey ? '#b4a094' : brown;
  const capped = hero || style === 'hoodie' || grey || style === 'guard' || style === 'fire';
  s.joint = 'head';
  // Only the crown gives way to a fitted hat. The cropped nape and side
  // locks use the same hair dye under headwear as on the uncovered scalp.
  if (!hero) {
    s.tint = grey ? 0 : -5;
    const dye = grey ? hair : '#e5d7cb';
    s.egg(dye, [x - 0.123, y - 0.056, 0], [0.082, 0.101, 0.179], 9);
    // The five residents can change headwear at runtime. Leave a fitted
    // hairline around the temples and a low dome inside even a shallow cap.
    const resident = grey || style === 'polo' || style === 'hoodie' || style === 'dress' || style === 'jogger';
    if (resident) {
      s.profile(
        dye,
        [x - 0.009, y, 0],
        [
          [0.026, 0.177, 0.194, -0.024],
          [0.083, 0.207, 0.211],
          [0.113, 0.196, 0.2],
          [0.161, 0.126, 0.156],
          [0.18, 0.052, 0.074],
        ],
        s.segments + 2,
      );
      if (!grey)
        s.egg(dye, [x + 0.178, y + 0.112, -0.043], [0.032, 0.033, 0.082], 9, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.32));
    }
    for (const [, k] of sides) {
      s.egg(dye, [x + 0.034, y + 0.003, 0.187 * k], [0.054, 0.077, 0.023], 8);
      if (resident) s.egg(dye, [x + 0.083, y + 0.053, 0.172 * k], [0.064, 0.103, 0.042], 8, pitch(-0.19));
      if (female) s.egg(dye, [x - 0.134, y - 0.079, 0.121 * k], [0.091, 0.148, 0.077], 9);
    }
  }
  s.tint = grey ? -21 : -2;
  s.egg(hair, [x - 0.08, y + 0.014, 0], [0.145, 0.163, 0.201], s.segments);
  if (!capped) s.egg(hair, [x, y + 0.119, 0], [0.205, 0.117, 0.211]);
  for (const [, k] of sides) {
    if (!hero) s.egg(hair, [x + 0.075, y + 0.013, k * 0.168], [0.064, 0.108, 0.043], 10, pitch(-0.2));
    if (!capped) s.egg(hair, [x + 0.103, y + 0.102, k * 0.129], [0.075, 0.11, 0.068], 10, pitch(-0.64));
    if (female && !hero) s.egg(hair, [x - 0.122, y - 0.049, 0.122 * k], [0.124, 0.18, 0.111], 10, pitch(-0.4));
  }
  if (!capped)
    for (let i = 0; i < 4; i++) {
      const curl = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.6 + i * 0.1);
      s.egg(
        i % 2 || grey ? hair : '#703b28',
        [x + 0.156, y + 0.133 + Math.sin(i) * 0.024, -0.094 + i * 0.055],
        [0.054, 0.092, 0.051],
        9,
        curl,
      );
    }
  if (female && hero) ponytail(s, x, y, hair);
  s.tint = 0;
  s.joint = 'head';
  if (capped) temples(s, x, y, hair, grey, hero && female);
  if ((hero && !casual) || style === 'guard' || style === 'fire') cap(s, x, y, style, hero && !female);
  if (hero && !female)
    for (const [, k] of sides) {
      s.egg(brown, [x + 0.091, y - 0.045, k * 0.168], [0.037, 0.077, 0.026], 10, pitch(0.13));
      s.egg('#6b3020', [x + 0.159, y + 0.066, k * 0.102], [0.027, 0.019, 0.047], 10);
    }
  s.tint = 0;
  if (grey || style === 'jogger' || style === 'clerk') {
    // Dedicated spectacle tag for head-local fitting on the shared campaign rig.
    s.tint = -6;
    spectacles(s, x, y);
    s.tint = 0;
  }
  if (grey) for (const [, k] of sides) s.egg('#ddd3be', [x + 0.191, y - 0.075, k * 0.046], [0.022, 0.027, 0.061], 8);
}

function spectacles(s: Sculpt, x: number, y: number) {
  for (const [, k] of sides) {
    const lens = (a: number): Point => [x + 0.212 - 0.018 * Math.cos(a), y + 0.059 * Math.sin(a), k * (0.084 + 0.062 * Math.cos(a))];
    const n = s.segments <= 6 ? 8 : 12;
    for (let i = 0; i < n; i++)
      s.rod(ink, lens((i * Math.PI * 2) / n), lens(((i + 1) * Math.PI * 2) / n), 0.008, 0.008, s.segments <= 6 ? 3 : 5);
    s.rod(ink, lens(0), [x + 0.01, y, k * 0.218], 0.007);
  }
  s.rod(ink, [x + 0.228, y + 0.01, -0.025], [x + 0.228, y + 0.01, 0.025], 0.007);
}

function cap(s: Sculpt, x: number, y: number, style: Costume, reverse: boolean) {
  const fire = style === 'fire',
    guard = style === 'guard';
  const panel = guard ? ink : fire ? scarlet : reverse ? teal : cream;
  const trim = guard ? ink : fire ? gold : scarlet;
  const n = Math.max(14, s.segments * 2);
  s.profile(
    panel,
    [x - 0.012, y, 0],
    [
      [0.102, 0.24, 0.239],
      [0.139, 0.239, 0.235],
      [0.172, 0.227, 0.225],
      [0.208, 0.204, 0.208],
      [0.238, 0.166, 0.174],
      [0.262, 0.116, 0.126],
      [0.277, 0.061, 0.067],
      [0.281, 0, 0],
    ],
    n,
  );
  s.profile(
    fire ? gold : guard ? '#374d67' : teal,
    [x - 0.012, y, 0],
    [
      [0.093, 0.235, 0.234],
      [0.096, 0.244, 0.242],
      [0.106, 0.245, 0.243],
      [0.122, 0.243, 0.241],
      [0.126, 0.237, 0.236],
    ],
    n,
  );
  if (fire) s.egg(trim, [x + 0.022, y + 0.109, 0], [0.318, 0.018, 0.29], 16, pitch(0.048));
  else {
    // Sew a shallow convex bill with a rolled edge. Span across the
    // head first, then wrap from the underside around the leading edge.
    const rows: Point[][] = [];
    const shades: number[] = [];
    for (const [depth, rise, light] of [
      [0, -0.01, 0.53],
      [0.5, -0.011, 0.58],
      [0.964, -0.011, 0.67],
      [0.992, -0.008, 0.77],
      [1, 0, 0.89],
      [0.987, 0.009, 1.08],
      [0.952, 0.013, 1.06],
      [0.7, 0.013, 1.02],
      [0.35, 0.012, 0.91],
      [0, 0.01, 0.84],
      [0, -0.01, 0.6],
    ]) {
      const row: Point[] = [];
      for (let i = 0; i <= n; i++) {
        const angle = Math.PI * (i / n - 0.5);
        const z = Math.sin(angle),
          span = Math.cos(angle);
        const reach = 0.091 + (guard ? 0.262 : 0.226) * span * depth;
        row.push([x + reach, y + 0.124 + rise * span - 0.038 * z * z - (guard ? 0.018 : -0.004) * depth ** 2, 0.218 * z]);
      }
      rows.push(row.reverse());
      shades.push(light);
    }
    s.sheet(trim, rows, shades);
  }
  s.egg(trim, [x - 0.013, y + 0.283, 0], [0.033, 0.018, 0.033], 12);
  s.egg(panel, [x + 0.201, y + 0.187, 0], [0.031, 0.066, 0.079], 12, pitch(0.35));
  if (guard || fire) return;
  const symbol = reverse ? cream : teal;
  s.box(symbol, [x + 0.231, y + 0.188, 0], [0.018, 0.087, 0.028], 0.004);
  s.box(symbol, [x + 0.232, y + 0.188, 0], [0.019, 0.028, 0.088], 0.004);
}
