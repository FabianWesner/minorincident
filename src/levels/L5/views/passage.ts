import { platformLights } from './platformLights';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

const { navySeam, denim, backpackTeal, tealDark, picketWhite, canvasTan, brass, windowGlow, brick } = palette;
export const tunnel = { halfWidth: 2.409, outside: 4.828, front: 3.74, back: -2.874 };
const both = [-1, 1];

// A porcelain-lined stair with two copper-capped returns. The open ends
// face the street. The lower plinths keep the group readable from above.
export function passage(low: boolean) {
  const s = new Sculpt();
  const { halfWidth, outside, front, back } = tunnel;
  const span = outside - halfWidth;
  const width = outside * 2;
  const depth = front - back;
  const mid = (front + back) / 2;
  const thickness = 3.97;
  // The last tread meets a landing. The tiled wall turns away to the right behind the pier.
  const end = back - thickness;
  s.box(navySeam, [0, 1.48, end], [width, 2.96, 0.18]);
  s.box('#473f42', [0, 0.078, back - 1.65], [width, 0.15, 4.65]);
  for (let i = 0; i < 8; i++) {
    const z = back + 0.39 - i * 0.55;
    s.box(i % 2 ? '#514946' : '#554c47', [0, 0.154, z], [2.4, 0.016, 0.535]);
    s.box(brass, [1.01, 0.168, z], [0.063, 0.012, 0.55]);
  }
  for (const side of both) {
    const x = side * 1.32;
    s.box(tealDark, [x, 1.48, back - 0.8], [0.25, 2.96, 1.76]);
    s.rod(brass, [side * 1.103, 0.98, -2.093], [side * 1.103, 0.98, back - 1.68], 0.041);
  }
  s.box(tealDark, [-0.76, 1.48, back - 2.52], [2.54, 2.96, 0.32]);
  for (let i = 0; i < 7; i++) {
    const y = 0.35 + i * 0.36;
    s.box(i === 3 ? backpackTeal : '#6b7976', [-0.57, y, back - 2.347], [2.129, 0.346, 0.033]);
    s.box(i === 3 ? brass : '#99745b', [1.24, y, end + 0.13], [1.44, 0.346, 0.046]);
  }
  s.box(brass, [0.51, 1.41, back - 2.34], [0.057, 2.52, 0.063]);
  s.box(windowGlow, [0.81, 2.33, end + 0.18], [0.56, 0.092, 0.08]);
  s.rod(brass, [1.103, 0.98, back - 1.68], [2.1, 0.98, back - 1.68], 0.041);
  for (const k of both) {
    const x = k * (halfWidth + span / 2);
    s.box(tealDark, [x, 0.702, mid], [span, 1.41, depth]);
    s.box(backpackTeal, [x, 1.827, mid - 1.024], [span, 1.07, depth - 2.045]);
    s.box(tealDark, [x, 2.543, mid - 2.21], [span, 0.822, depth - 4.418]);
    for (const [h, offset] of [
      [1.416, 0],
      [2.378, 2.03],
      [2.991, 4.402],
    ]) {
      s.box(canvasTan, [x, h, mid - offset / 2], [span + 0.091, 0.132, depth - offset], 0.032);
      s.box(brass, [x, h - 0.092, mid - offset / 2], [span + 0.107, 0.044, depth - offset + 0.025]);
    }
    for (let i = 0; i < 4; i++) {
      s.box(i === 1 ? backpackTeal : picketWhite, [k * (halfWidth - 0.024), 0.227 + i * 0.313, mid], [0.071, 0.291, depth], 0);
    }
    platformLights(s, x, front);
    const sign = front + 0.098;
    s.box(navySeam, [x, 0.74, sign], [1.829, 1.168, 0.168], 0.066);
    s.box(backpackTeal, [x, 0.765, sign + 0.084], [1.621, 0.926, 0.073], 0.039);
    if (k < 0) {
      const z = sign + 0.166;
      for (const [r, ink, d] of [
        [0.391, brass, 0],
        [0.28, tealDark, 0.043],
      ] as const) {
        s.rod(ink, [x, 0.764, z + d - 0.045], [x, 0.764, z + d], r, r, 22);
      }
      s.box(picketWhite, [x, 0.764, z + 0.056], [1.049, 0.151, 0.064], 0.023);
    } else {
      for (const i of both) {
        const y = 0.795 + i * 0.108,
          z = sign + 0.136;
        const colour = i > 0 ? brick : windowGlow;
        s.rod(colour, [x - 0.625, y - 0.105, z], [x - 0.128, y - 0.105, z], 0.032);
        s.rod(colour, [x - 0.128, y - 0.105, z], [x + 0.084, y + 0.111, z], 0.032);
        s.rod(colour, [x + 0.084, y + 0.111, z], [x + 0.625, y + 0.111, z], 0.032);
        for (const t of [-0.51, -0.251, 0.226, 0.503]) {
          const v = y + Math.sign(t) * 0.108;
          s.rod(picketWhite, [x + t, v, z], [x + t, v, z + 0.046], 0.056);
        }
      }
    }
    for (const n of both) {
      const post = x + n * 0.983;
      s.profile(
        tealDark,
        [post, 0, front - 0.126],
        [
          [0.072, 0.166, 0.166],
          [1.427, 0.161, 0.161],
          [1.561, 0.096, 0.096],
          [1.807, 0.065, 0.065],
        ],
        low ? 6 : 10,
      );
      s.rod(brass, [post, 1.741, front - 0.126], [post, 1.815, front - 0.126], 0.159, 0.169, 10);
    }
    for (let i = 0; i < 3; i++) {
      const dx = k * (1.809 + i * 0.858);
      s.box(picketWhite, [dx, 1.419, back + 0.048], [0.835, 2.779, 0.117]);
      s.box(backpackTeal, [dx, 1.598, back + 0.116], [0.838, 0.384, 0.059]);
    }
  }
  s.box(brass, [0, 2.512, back + 0.064], [3.224, 0.123, 0.141]);
  s.box(canvasTan, [0, 2.998, back - thickness / 2], [width + 0.078, 0.152, thickness + 0.042], 0.043);
  return s;
}
