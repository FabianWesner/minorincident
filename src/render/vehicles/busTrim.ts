import { Color, type BufferGeometry } from 'three/webgpu';
import type { Materials } from '../Materials';
import { Sculpt } from '../props/Sculpt';

const navy = '#1d4058',
  dark = '#1a2c39',
  brass = '#ffb632',
  silver = '#a5b4b8';

function fan(s: Sculpt, x: number, low: boolean) {
  const n = low ? 10 : 20;
  s.profile(
    navy,
    [x, 3.051, 0],
    [
      [0, 0.481, 0.481],
      [0.047, 0.465, 0.465],
    ],
    n,
  );
  s.profile(
    dark,
    [x, 3.097, 0],
    [
      [0, 0.429, 0.429],
      [0.006, 0.429, 0.429],
    ],
    n,
  );
  for (let i = 0; i < 8; i++) {
    const a = (2 * Math.PI * i) / 8;
    s.box('#617882', [x + Math.cos(a) * 0.219, 3.105, Math.sin(a) * 0.219], [0.34, 0.011, 0.094], 0, 0.28 - a);
  }
  s.profile(
    silver,
    [x, 3.105, 0],
    [
      [0, 0.111, 0.111],
      [0.03, 0.095, 0.095],
    ],
    n,
  );
  if (!low)
    for (let j = -4; j <= 4; j++) {
      const z = j * 0.082,
        half = Math.sqrt(0.425 ** 2 - z * z);
      s.rod('#a7b2b3', [x - half, 3.133, z], [x + half, 3.133, z], 0.011, 0.011, 4);
    }
}

/** Trim on the coach's existing solid surfaces, in chassis coordinates.
 * The near door folds at x 3.2 and both axles need clear wheel arches. */
export function coachTrim(low: boolean) {
  const s = new Sculpt(low ? 6 : 9);
  // Leave the central fleet number clear between the two fan housings.
  const fanOffsetM = 1.34;
  for (const x of [-fanOffsetM, fanOffsetM]) fan(s, x, low);
  for (const x of [-3.5, 2.1]) {
    s.box(navy, [x, 2.978, 0], [0.536, 0.019, 0.545]);
    for (let i = -3; i <= 3; i++) s.box(silver, [x + i * 0.075, 2.998, 0], [0.044, 0.027, 0.508]);
  }
  for (const k of [-1, 1]) {
    // Gold waistline, cream rain gutter, stepped rub rail.
    const z = k * 1.251;
    s.box(navy, [-0.14, 2.427, z], [8.37, 0.153, 0.035]);
    s.box(brass, [-0.14, 2.383, z + k * 0.018], [8.369, 0.032, 0.012]);
    s.box('#9da4a5', [-0.14, 2.529, k * 1.242], [8.366, 0.05, 0.052]);
    const end = k < 0 ? 3.14 : 4.03;
    s.box(navy, [(end - 4.23) / 2, 1.151, z], [4.23 + end, 0.146, 0.039]);
    s.box(brass, [(end - 4.23) / 2, 1.189, z + k * 0.017], [4.23 + end, 0.041, 0.016]);
    for (const x of [-3.96, -2.62, -1.31, 0, 1.31, 2.62, 3.88]) {
      s.box(dark, [x, 2.452, k * 1.269], [0.218, 0.098, 0.037]);
      s.box(x < -3 ? '#ed4d31' : brass, [x, 2.461, k * 1.292], [0.132, 0.059, 0.022]);
    }
    // Small service doors flank the original evacuation lettering.
    for (const x of [-1.712, -0.898, 1.204]) {
      s.box('#859ba0', [x, 0.713, z], [0.771, 0.672, 0.014]);
      s.box('#f5e3bb', [x, 0.713, k * 1.265], [0.72, 0.617, 0.019]);
      s.box(navy, [x, 0.917, k * 1.278], [0.18, 0.047, 0.021]);
      s.box(silver, [x, 0.903, k * 1.292], [0.104, 0.017, 0.007]);
    }
    s.box(navy, [-0.269, 0.367, z], [3.725, 0.147, 0.072]);
    for (const x of [-1.98, -1.79, -0.08, 0.109, 1.274, 1.464]) s.box(brass, [x, 0.376, k * 1.291], [0.146, 0.057, 0.015]);
    for (const x of [-4.066, 3.116]) s.box(brass, [x, 0.64, k * 1.264], [0.192, 0.093, 0.027]);
    // The rear cap keeps the destination panel and tail lamps uncovered.
    s.box(navy, [-4.604, 0.927, k * 0.754], [0.032, 0.415, 0.453]);
    for (let j = -2; j <= 2; j++) s.box(silver, [-4.628, 0.932 + j * 0.074, k * 0.754], [0.031, 0.029, 0.357]);
    s.box('#e45031', [-4.608, 1.254, k * 0.732], [0.051, 0.105, 0.664]);
  }
  s.box(navy, [-4.604, 2.422, 0], [0.035, 0.151, 1.877]);
  for (let i = -2; i <= 2; i++) s.box(brass, [-4.63, 2.433, i * 0.29], [0.022, 0.069, 0.152]);
  return s;
}

// The profiled coach wheels are batched in axle space. Pick out the
// existing concentric casting without another mesh or a second pivot.
export function coachHub(geometry: BufferGeometry, radius: number, materials: Materials) {
  const position = geometry.getAttribute('position');
  const swatch = geometry.getAttribute('_palette');
  const rim = materials.nearest(new Color(silver));
  const cap = materials.nearest(new Color('#647684'));
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i)) / radius;
    if (r < 0.7) swatch.setX(i, r < 0.3 ? cap : rim);
  }
}
