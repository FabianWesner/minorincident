import { borderFlowers } from './floweringTrees';
import { Sculpt, type Point } from '../props/Sculpt';

const steel = '#44616d',
  shadow = '#293346',
  chrome = '#bbd7cd',
  brass = '#ffb337',
  red = '#dc4b33',
  linen = '#ffedcd';

/** A wall-mounted reel. A flat mounting plate lets these sit entirely
 * inside the existing wall margin of a service bay. */
export function reel(s: Sculpt, x: number, y: number, r: number, paint: string) {
  s.rod(shadow, [x, y, 0], [x, y, 0.072], r, r, 24);
  s.rod(paint, [x, y, 0.073], [x, y, 0.112], r * 0.91, r * 0.9, 24);
  for (let j = 0; j < 3; j++) {
    const ring = (i: number): Point => [
      x + Math.cos((i * Math.PI) / 10) * (0.4 + 0.18 * j) * r,
      y + Math.sin((i * Math.PI) / 10) * (0.4 + 0.18 * j) * r,
      0.125,
    ];
    for (let i = 0; i < 20; i++) s.rod(linen, ring(i), ring(i + 1), r * 0.071, r * 0.071, 5);
  }
  s.rod(shadow, [x, y, 0.114], [x, y, 0.185], r * 0.236, r * 0.207, 12);
  s.rod(chrome, [x, y, 0.135], [x, y, 0.161], r * 0.266, r * 0.263, 12);
  s.rod(paint, [x + r * 0.766, y, 0.125], [x + r * 0.847, y - r * 1.338, 0.121], 0.033);
  s.box(brass, [x + r * 0.847, y - r * 1.338, 0.121], [0.103, 0.187, 0.108], 0.024);
}

function light(s: Sculpt, x: number, y: number, z = 0) {
  s.box(shadow, [x, y, z + 0.042], [1.124, 0.188, 0.092], 0.024);
  s.box('#fff2ae', [x, y, z + 0.103], [1.047, 0.13, 0.065], 0.023);
  for (const k of [-1, 1]) s.box(steel, [x + k * 0.418, y, z + 0.134], [0.023, 0.129, 0.021]);
}

export function station() {
  const s = new Sculpt(8);
  s.box('#903b32', [0, 1.23, 0.018], [7.83, 1.54, 0.046]);
  s.box(brass, [0, 2.046, 0.042], [7.84, 0.086, 0.04]);
  s.box(linen, [0, 2.135, 0.042], [7.84, 0.035, 0.042]);
  for (const k of [-1, 1]) {
    const row = k * 2.569;
    // Enclose the two existing rear planters within the locker depth.
    s.box(steel, [row, 1.53, 0.333], [2.019, 1.99, 0.668], 0.026);
    s.box('#b52e28', [row, 2.533, 0.367], [2.082, 0.068, 0.767], 0.016);
    for (const x of [row - 0.94, row + 0.94]) s.rod(steel, [x, 2.52, 0.341], [x, 2.766, 0.673], 0.025);
    light(s, row, 2.766, 0.633);
    s.box(shadow, [row, 0.57, 0.741], [2.05, 0.16, 0.228]);
    s.box(steel, [row, 0.679, 0.789], [2.09, 0.064, 0.34], 0.019);
    s.box(chrome, [row, 0.693, 0.962], [2.05, 0.023, 0.016]);
    // Spare helmets hanging above the end vents.
    for (const x of [row - 0.674, row + 0.674]) {
      s.box(shadow, [x, 2.52, 0.727], [0.064, 0.166, 0.183]);
      s.egg(brass, [x, 2.581, 0.811], [0.149, 0.135, 0.17], 12);
      s.egg('#cc6625', [x, 2.507, 0.849], [0.197, 0.026, 0.215], 12);
      s.box(shadow, [x, 2.57, 0.973], [0.128, 0.116, 0.028], 0.017);
      s.box(linen, [x, 2.577, 0.989], [0.067, 0.072, 0.018]);
    }
    for (let i = -1; i <= 1; i++) {
      const x = row + i * 0.673;
      s.box(steel, [x, 1.52, 0.703], [0.669, 1.978, 0.118], 0.019);
      s.box(i === 0 ? red : '#b52e28', [x, 1.52, 0.782], [0.626, 1.868, 0.068], 0.028);
      for (const h of [0.81, 2.108]) for (let n = 0; n < 3; n++) s.box(shadow, [x, h + n * 0.065, 0.818], [0.379, 0.028, 0.021]);
      s.box(chrome, [x, 1.881, 0.82], [0.233, 0.111, 0.018]);
      s.box(linen, [x, 1.881, 0.834], [0.19, 0.08, 0.016]);
      s.box(shadow, [x + 0.195, 1.492, 0.819], [0.092, 0.246, 0.051], 0.029);
      s.box(brass, [x + 0.193, 1.494, 0.855], [0.043, 0.132, 0.033], 0.014);
    }
    reel(s, k * 0.916, 1.58, 0.44, red);
    s.rod(steel, [k * 1.5, 0.48, 0.088], [k * 1.5, 3.98, 0.088], 0.05);
    for (const y of [0.79, 1.93, 2.626]) s.rod(chrome, [k * 1.5, y, 0.088], [k * 1.5, y + 0.1, 0.088], 0.068);
  }
  s.box(shadow, [0, 0.49, 0.044], [7.82, 0.148, 0.11]);
  // Raised first aid enamel on the centre post.
  s.box('#137267', [0, 1.68, 0.093], [0.699, 0.702, 0.143], 0.056);
  s.box(linen, [0, 1.68, 0.172], [0.397, 0.135, 0.02]);
  s.box(linen, [0, 1.68, 0.175], [0.135, 0.397, 0.02]);
  return s;
}

/** The station apron has tufts modeled into the slabs on both sides.
 * Surround the exposed ones with red-glazed, low planting troughs.
 * Keep the entrance, door steps and parking guides clear. */
export function stationBorder(compact: boolean) {
  const s = new Sculpt(6);
  for (const k of [-1, 1]) {
    const z = 5.489 * k;
    // On the exported model the north clump reaches local x = 5.66.
    const end = k < 0 ? 5.777 : 5.302;
    const length = end - 2.393;
    const x = end - length / 2;
    s.box('#532f31', [x, 0.435, z], [length - 0.091, 0.235, 0.498], 0.033);
    s.box('#af4637', [x, 0.515, z], [length - 0.044, 0.151, 0.561], 0.032);
    s.box('#f2945d', [x, 0.592, z], [length, 0.068, 0.596], 0.031);
    s.box('#532f31', [x, 0.622, z], [length - 0.099, 0.021, 0.499]);
    for (let j = 0; j < 3; j++) {
      const px = x + (j - 1) * (length / 2 - 0.152);
      s.box(brass, [px, 0.513, z - k * 0.284], [0.048, 0.105, 0.012]);
    }
    borderFlowers(s, x, z, k, length, compact);
  }
  return s;
}

export function lintel() {
  const s = new Sculpt(8);
  // Return over the raised shields on the old signboard, right up to
  // its masonry fixings. The post reflectors sit on the existing guards.
  s.box(shadow, [0, 4.76, -0.133], [6.274, 1.256, 0.246], 0.024);
  for (const z of [-3.081, 3.081]) s.box(brass, [z, 4.76, -0.119], [0.051, 1.264, 0.219]);
  for (const x of [-4.1, -0.3, 0.29, 4.08]) {
    for (const y of [0.901, 1.152]) {
      s.rod('#a74a28', [x, y, 0.01], [x, y + 0.119, 0.01], 0.15, 0.15, 16);
      s.rod(linen, [x, y + 0.029, 0.01], [x, y + 0.091, 0.01], 0.154, 0.154, 16);
    }
  }
  // Reflective studs follow the painted parking lines to the road.
  for (const x of [-3.97, -0.17, 0.21, 4.04]) {
    for (let i = 0; i < 8; i++) {
      const dz = 0.314 + i * 0.466;
      s.box(shadow, [x, 0.42, dz], [0.131, 0.012, 0.097]);
      s.box('#fff2bb', [x, 0.428, dz], [0.093, 0.012, 0.064]);
    }
  }
  return s;
}

// Mounted in the shutter's local space. The slats, windows and reflectors
// should follow the mission's closing animation on both sides.
export function rollerTrim() {
  const s = new Sculpt(8);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const y = -1.583 + 0.4 * i;
      s.box('#e67151', [0, y + 0.024, side * 0.075], [3.544, 0.029, 0.022]);
      s.box('#7e252a', [0, y + 0.372, side * 0.075], [3.544, 0.023, 0.022]);
    }
    for (const k of [-1, 1]) {
      s.box(shadow, [k * 1.691, 0, side * 0.094], [0.129, 3.185, 0.071]);
      s.box(steel, [k * 1.69, 0, side * 0.146], [0.084, 3.186, 0.042]);
      s.box(chrome, [k * 1.67, 0, side * 0.171], [0.017, 3.181, 0.011]);
      for (let i = 0; i < 4; i++) {
        const x = k * (0.219 + i * 0.4);
        s.box(shadow, [x, 0.606, side * 0.085], [0.337, 0.256, 0.041], 0.022);
        s.box('#284256', [x, 0.624, side * 0.112], [0.29, 0.176, 0.015]);
        s.box('#83a4aa', [x, 0.657, side * 0.124], [0.285, 0.054, 0.013]);
      }
    }
    for (const y of [-0.493, -0.578]) s.box(linen, [0, y, side * 0.086], [3.25, 0.04, 0.021]);
    s.box(shadow, [0, -1.54, side * 0.078], [3.604, 0.117, 0.086]);
    s.box(brass, [0, -1.496, side * 0.127], [3.585, 0.042, 0.034]);
  }
  return s.geometry();
}
