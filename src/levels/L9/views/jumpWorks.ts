import { Sculpt } from '../../../render/props/Sculpt';
import type { l9Course } from '../data';
type Obstacle = (typeof l9Course.ramps)[number];
const steel = '#61717b',
  dark = '#343646',
  earth = '#774f38',
  sand = '#c99358',
  amber = '#ffb539';
const angle = 0.18,
  half = 6;
const xAt = (u: number) => Math.cos(angle) * u;
const topAt = (u: number) => 1.23 + 0.16 * Math.cos(angle) + Math.sin(angle) * u;

// The first cross-section of the authored plate is a step above grade.
// A short toe plate joins it to the asphalt. Steel straps wrap the far end.
function fasten(s: Sculpt, low: boolean) {
  const lip = xAt(-half),
    end = xAt(half),
    rise = topAt(-half);
  s.sheet(
    dark,
    [
      [
        [lip - 1.42, 0.042, -3.3],
        [lip - 1.42, 0.042, 3.3],
      ],
      [
        [lip, rise, -3.3],
        [lip, rise, 3.3],
      ],
    ],
    [0.81, 1.3],
  );
  s.box(dark, [lip + 0.02, rise * 0.46, 0], [0.095, rise, 6.51]);
  for (let i = 0; i < 16; i++) {
    const u = i * 0.749 - half;
    s.rod(dark, [xAt(u), topAt(u), -3.18], [xAt(u), topAt(u), 3.18], 0.029, 0.029, 4);
    if (!low)
      for (const side of [-1, 1]) {
        const z = side * 2.83;
        s.rod(steel, [xAt(u), topAt(u), z], [xAt(u), topAt(u) + 0.051, z], 0.081, 0.067, 6);
      }
  }
  for (const z of [-2.84, -1.47, 0, 1.47, 2.84]) {
    s.box('#91827a', [end + 0.037, 1.14, z], [0.142, 2.28, 0.19]);
    for (const y of [0.27, 2.08]) s.box(amber, [end + 0.121, y, z], [0.036, 0.14, 0.149]);
  }
  for (let i = 0; i < 13; i++) s.box(i % 2 ? dark : amber, [end + 0.043, 2.241, (i - 6) * 0.494], [0.129, 0.32, 0.49]);
  for (const z of [-2.84, 2.84]) {
    s.box(amber, [12, 0.535, z], [5.87, 0.041, 0.087]);
    s.box(steel, [12, 0.268, z * 1.126], [5.7, 0.19, 0.037]);
  }
}

/** Use the exact top line of the driving plate. The spalled shoulder
 * hides its underside and joins the lower six-metre landing. */
export function jump(ramp: Obstacle, low: boolean) {
  const s = new Sculpt(8),
    hard = ramp.id === 'overpass',
    pile = ramp.id === 'wreck-pile';
  const base = hard ? steel : pile ? dark : earth;
  const left = xAt(-half),
    right = xAt(half);
  for (const k of [-1, 1]) {
    s.sheet(
      base,
      [
        [
          [left, 0.013, 3.271 * k],
          [right, 0.013, 3.271 * k],
        ],
        [
          [left, topAt(-half), 3.271 * k],
          [right, topAt(half), 3.271 * k],
        ],
      ].map(row => (k < 0 ? row.reverse() : row)) as [number, number, number][][],
      [0.5, 1.08],
    );
    for (let i = 0; i < 12; i++) {
      const u = i - 5.5,
        x = xAt(u),
        y = topAt(u);
      s.rod(
        i % 2 ? dark : amber,
        [xAt(u - 0.495), topAt(u - 0.495), 3.211 * k],
        [xAt(u + 0.495), topAt(u + 0.495), 3.211 * k],
        0.092,
        0.092,
        5,
      );
      if (hard || pile) {
        s.box(pile ? ['#c76d49', steel, '#ae8946'][i % 3] : steel, [x, y * 0.495, 3.242 * k], [0.866, y * 0.892, 0.146], 0.06);
        if (!low || i % 2 === 1) s.rod(dark, [x, y * 0.465, 3.283 * k], [x, y * 0.465, 3.35 * k], Math.min(0.31, y * 0.32));
      } else {
        s.egg(i % 3 ? '#956c48' : '#778040', [x, 0.514 * y, 3.159 * k], [0.69, y * 0.493, 0.327], low ? 5 : 8);
      }
    }
    for (let j = 0; j < 3; j++) {
      const u = j * 2.9 - 4;
      s.rod('#ffe291', [xAt(u), topAt(u) + 0.03, k * 2.56], [xAt(u + 1.11), topAt(u + 1.11) + 0.03, k * 0.082], 0.137, 0.137, 4);
    }
    for (let i = 0; i < 6; i++) s.box(i % 2 ? sand : base, [9.5 + i, 0.266, 3.082 * k], [0.967, 0.426, 0.235], 0.036);
  }
  s.sheet(
    hard ? steel : pile ? '#a16a38' : '#96855c',
    [
      [
        [left, topAt(-half), -3.3],
        [left, topAt(-half), 3.3],
      ],
      [
        [right, topAt(half), -3.3],
        [right, topAt(half), 3.3],
      ],
    ],
    [0.81, 1.2],
  );
  s.box(base, [right - 0.064, topAt(half) * 0.49, 0], [0.119, topAt(half) * 0.975, 6.527]);
  s.box(base, [12, 0.248, 0], [6, 0.495, 6.4], 0.09);
  for (let i = 0; i < 6; i++) s.box(i % 2 ? base : dark, [9.5 + i, 0.5, 0], [0.976, 0.021, 5.896]);
  fasten(s, low);
  return s;
}

export function boost() {
  const s = new Sculpt();
  for (let i = 0; i < 4; i++)
    for (const k of [-1, 1]) {
      const x = i * 2 - 3;
      s.box('#542d30', [x, 0.053, k * 2.214], [0.831, 0.043, 4.218], 0, k * 0.207);
      s.box('#ed652f', [x, 0.077, k * 2.214], [0.736, 0.021, 4.22], 0, k * 0.207);
      s.box('#ffe69b', [x + 0.179, 0.093, k * 2.178], [0.101, 0.021, 4.22], 0, k * 0.207);
    }
  return s;
}
