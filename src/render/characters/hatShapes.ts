import { Quaternion, Vector3 } from 'three';
import { Sculpt, type Point } from '../props/Sculpt';

const tilt = (r: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), r);
const roll = (r: number) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), r);
const light = '#fff6e6',
  mid = '#e0d4c9',
  dark = '#997e73';
/** Campaign heads share one cross section, with the eye line 135 mm above
 * the head pivot. These pieces are already head-local and instanced by style.
 * Neutral swatches take the existing hair or fabric colour per wearer. */
export function campaignHeadwear(id: string, low: boolean) {
  const hair = id.startsWith('acc.hair-');
  const count = hair ? (low ? 10 : 16) : low ? 14 : 22,
    s = new Sculpt(count);
  const tuft = (p: Point, r: Point, angle = 0, tone = mid, side = false) => {
    s.egg(tone, p, r, low ? 9 : 13, side ? roll(angle) : tilt(angle));
  };
  const tools = { s, count, tuft, low };
  return hair ? styleHair(id, tools) : fitHat(id, tools);
}
interface Kit {
  s: Sculpt;
  count: number;
  low: boolean;
  tuft: (p: Point, r: Point, angle?: number, tone?: string, side?: boolean) => void;
}
function styleHair(id: string, { s, count, tuft, low }: Kit) {
  const puff = id === 'acc.hair-afro',
    long = id === 'acc.hair-long-straight',
    parted = id === 'acc.hair-side-part';
  const crop = id === 'acc.hair-short-crop';
  // Crown rolls back from the temples. The ear and spectacle hinges are
  // left exposed on both sides, even on the two long styles.
  s.profile(
    mid,
    [-0.021, 0, 0],
    [
      [0.166, 0.16, 0.191, -0.043],
      [0.21, 0.211, 0.218, -0.014],
      [0.26, 0.224, 0.223],
      [0.32, 0.186, 0.192, -0.014],
      [0.369, 0.115, 0.124, -0.023],
      [0.385, 0, 0, -0.028],
    ],
    count,
  );
  if (puff) {
    tuft([-0.073, 0.299, 0], [0.268, 0.213, 0.276], 0, mid);
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5;
      tuft(
        [Math.cos(a) * 0.177 - 0.056, 0.271 + 0.029 * Math.cos(3 * a), 0.201 * Math.sin(a)],
        [0.122, 0.099 + 0.017 * (j % 3), 0.109],
        0,
        j % 3 ? mid : light,
      );
    }
  } else {
    for (const k of [-1, 1]) {
      tuft([-0.122, long ? 0.077 : 0.162, 0.141 * k], long ? [0.142, 0.263, 0.105] : [0.118, 0.133, 0.085], long ? -0.21 : 0.38, mid);
      if (long) tuft([-0.193, 0.083, 0.073 * k], [0.123, 0.281, 0.124], -0.26, dark);
    }
    // Run the fringe in continuous arcs across the forehead. Taper
    // towards the temples and expose a part on the asymmetrical cut.
    const sweep = (z: number, sign: number, length: number, y: number, rise: number) => {
      s.profile(
        light,
        [0.151, y, z],
        [
          [-0.25 * length, 0, 0, -0.078, 0.005],
          [0, 0.052, 0.044, -0.034, 0],
          [0.3 * length, 0.074, 0.057, -0.018, -rise * 0.25],
          [0.64 * length, 0.062, 0.047, -0.019, -rise * 0.72],
          [0.89 * length, 0.046, 0.032, -0.041, -rise],
          [length, 0, 0, -0.066, -rise * 1.14],
        ],
        low ? 7 : 10,
        roll((Math.PI * sign) / 2),
      );
    };
    if (crop) {
      sweep(0.04, -1, 0.16, 0.297, 0.046);
      sweep(-0.01, 1, 0.165, 0.31, -0.033);
    } else if (parted) {
      sweep(-0.072, 1, 0.249, 0.333, 0.096);
      sweep(-0.067, -1, 0.109, 0.281, -0.052);
    } else if (long) {
      sweep(0.004, 1, 0.178, 0.319, 0.082);
      sweep(-0.004, -1, 0.178, 0.319, -0.082);
    } else {
      sweep(0.063, -1, 0.211, 0.321, -0.058);
      sweep(0.045, 1, 0.128, 0.296, 0.044);
    }
    if (id === 'acc.hair-bun') {
      tuft([-0.154, 0.39, 0.033], [0.097, 0.061, 0.092], 0.62, dark);
      tuft([-0.183, 0.432, 0.032], [0.122, 0.118, 0.128], 0.42, light);
      tuft([-0.234, 0.412, -0.011], [0.094, 0.088, 0.119], 0.38, mid);
    }
    if (id === 'acc.hair-ponytail') {
      tuft([-0.206, 0.287, 0], [0.088, 0.077, 0.079], 0.26, dark);
      tuft([-0.302, 0.25, 0.012], [0.099, 0.19, 0.107], -0.48, light);
      tuft([-0.347, 0.13, -0.022], [0.084, 0.124, 0.082], -0.62, mid);
    }
  }
  return s.geometry();
}

function fitHat(id: string, kit: Kit) {
  const { s, count, tuft } = kit;
  const cap = id === 'acc.hat-baseball-cap',
    flat = id === 'acc.hat-flat-cap',
    hard = id === 'acc.hat-hard-hat',
    knit = id === 'acc.hat-beanie',
    sun = id === 'acc.hat-sun-hat',
    bucket = id === 'acc.hat-bucket-hat';
  if (!(cap || flat || hard || knit || sun || bucket)) return;
  const seat = 0.221,
    r = hard ? 0.25 : 0.234;
  s.profile(
    light,
    [-0.012, seat, 0],
    flat
      ? [
          [0, 0.223, 0.223],
          [0.053, 0.271, 0.253, 0.03],
          [0.108, 0.247, 0.235, 0.005],
          [0.16, 0.145, 0.154, -0.054],
          [0.176, 0, 0, -0.068],
        ]
      : bucket || sun
        ? [
            [0, 0.232, 0.235],
            [0.041, 0.232, 0.235],
            [0.14, 0.201, 0.21],
            [0.166, 0.177, 0.188],
            [0.169, 0.147, 0.152],
            [0.157, 0, 0],
          ]
        : [
            [0.002, r * 0.95, r * 0.96],
            [0.033, r, r],
            [0.094, r * 0.942, r * 0.942],
            [0.145, r * 0.78, r * 0.78],
            [0.187, r * 0.52, r * 0.52],
            [0.204, r * 0.28, r * 0.28],
            [0.211, 0, 0],
          ],
    count,
  );
  // A rounded welt hides the join between crown and brim. Dark underside
  // on the bills, with a much shallower fall than the old imported rims.
  s.profile(
    knit ? mid : dark,
    [-0.012, seat, 0],
    [
      [-0.007, r * 0.955, r * 0.955],
      [0.004, r * 1.013, r * 1.013],
      [knit ? 0.063 : 0.022, r * 1.017, r * 1.017],
      [knit ? 0.075 : 0.03, r * 0.992, r * 0.992],
    ],
    count,
  );
  if (cap || flat || hard) {
    const bill = cap ? 0.174 : 0.139;
    s.profile(
      mid,
      [0.187, seat + 0.012, 0],
      [
        [-0.014, bill * 0.9, 0.177],
        [-0.008, bill, 0.193],
        [0.006, bill, 0.193],
        [0.013, bill * 0.94, 0.184],
      ],
      count,
      tilt(-0.055),
    );
    if (!flat) tuft([0.209, 0.302, 0], [0.017, 0.041, 0.052], 0.36, light);
  }
  if (cap || flat) tuft([flat ? -0.08 : -0.012, flat ? 0.397 : 0.43, 0], [0.03, 0.017, 0.03], 0, dark);
  if (hard) {
    for (const k of [-1, 0, 1]) tuft([-0.019, 0.357 - 0.027 * Math.abs(k), k * 0.092], [0.202, 0.09, 0.019], 0, mid);
    s.egg(mid, [0, 0.236, 0], [0.274, 0.022, 0.277], count);
  }

  if (sun || bucket) wideBrim(kit, seat, sun);
  if (knit) tuft([-0.032, 0.446, 0], [0.056, 0.055, 0.057], 0, light);
  return s.geometry();
}

function wideBrim({ s, count }: Kit, seat: number, sun: boolean) {
  const w = sun ? 0.354 : 0.287;
  s.profile(
    light,
    [-0.012, seat, 0],
    [
      [0, 0.232, 0.232],
      [-0.014, w * 0.94, w * 0.94],
      [-0.012, w, w],
      [0, w, w],
      [0.015, w * 0.86, w * 0.86],
      [0.026, 0.221, 0.221],
    ],
    count,
  );
  s.profile(
    dark,
    [-0.012, seat, 0],
    [
      [0.021, 0.239, 0.242],
      [0.053, 0.232, 0.236],
    ],
    count,
  );
}
