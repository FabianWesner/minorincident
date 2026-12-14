import { Quaternion, Vector3 } from 'three';
import { Sculpt, type Point } from '../props/Sculpt';

const brass = '#eeb159',
  bronze = '#6d4940',
  leaf = ['#267360', '#388954', '#79aa39', '#abbe4d', '#528632'];
const vertical = new Vector3(0, 1, 0),
  across = new Vector3(1, 0, 0);
const spin = (yaw: number, tilt: number) =>
  new Quaternion().setFromAxisAngle(vertical, yaw).multiply(new Quaternion().setFromAxisAngle(across, tilt));

/** Clusters of folded leaves around a stem, with a tiny contrasting eye on each bloom. */
function spray(s: Sculpt, p: Point, scale: number, color: string, angle: number, compact = false) {
  const [x, y, z] = p;
  for (let i = 0; i < (compact ? 4 : 7); i++) {
    const a = angle + i * 2.4,
      r = scale * (0.71 + 0.29 * Math.sin(i * 9.2 + angle));
    s.profile(
      leaf[i % 5],
      p,
      [
        [0, 0, 0],
        [0.12 * r, 0.071 * r, 0.025 * r],
        [0.237 * r, 0, 0, 0, 0.039 * r],
      ],
      3,
      spin(a, i * 0.195 + 0.69),
    );
  }
  if (!color) return;
  const r = scale * 0.046;
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + angle;
    if (compact) {
      s.profile(
        color,
        [x + r * Math.cos(a), y + 0.126 * scale, z + r * Math.sin(a)],
        [
          [0, r * 1.14, r * 1.14],
          [r * 0.89, 0, 0],
        ],
        4,
        spin(angle, 0.42),
      );
      continue;
    }
    s.profile(
      color,
      [x + r * Math.cos(a), y + 0.126 * scale, z + r * Math.sin(a)],
      [
        [0, r, r],
        [r * 0.86, r * 0.64, r * 0.66],
      ],
      4,
      spin(angle, 0.42),
    );
  }
  s.egg('#ffbd34', [x, y + 0.168 * scale, z], [r * 0.79, r * 0.56, r * 0.79], compact ? 3 : 5);
}

/** Wrap the depot's clipped shrub, including the bare sphere on LOW.
 * Cluster the blooms on the street side, clear of the letter box lid. */
export function depotFlowers(s: Sculpt, compact: boolean) {
  const count = compact ? 9 : 13;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const h = (i / count) * 0.31 - 0.105;
    const r = Math.sqrt(0.302 ** 2 - h * h);
    const p: Point = [2.18 + r * Math.cos(a), 0.8 + h, 1.98 + r * Math.sin(a)];
    spray(s, p, 0.726, i % 2 ? '' : '#ffae45', -a, true);
  }
  spray(s, [2.193, 1.027, 2.067], 0.99, '#fff3bb', 1.82, compact);
  spray(s, [2.265, 0.947, 2.216], 0.791, '#ff715b', 0.37, compact);
  spray(s, [2.42, 0.879, 2.116], 0.938, '#ff715b', 2.14, compact);
}

/** Three existing flower markers share each wooden trough. Keep their
 * exact centres and put the new planting inside the old 120 × 60 cm box. */
export function troughs(markers: { kind: string; position: Point }[]) {
  const flowers = markers.filter(d => d.kind === 'flower' && Math.abs(d.position[1] - 0.38) < 0.001);
  return flowers.map(d => d.position).filter(([x, , z]) =>
    [-0.4, 0.4].every(step => flowers.some(({ position: [u, , v] }) => Math.abs(x + step - u) < 0.001 && Math.abs(z - v) < 0.001)),
  );
}

// The baked flowers have five diamond-shaped petals on a 34 cm stem.
// Follow their pitch and wrap the square centres in domed pollen heads.
function daisy(s: Sculpt, x: number, ink: string, compact: boolean) {
  for (let i = 0; i < 5; i++) {
    s.profile(
      ink, [x, 0.72, 0],
      [
        [0, 0, 0],
        [0.109, 0.086, 0.034],
        [0.17, 0.066, 0.031],
        [0.206, 0, 0],
      ],
      compact ? 4 : 7, spin(Math.PI * (0.5 - i * 0.4), 1.31),
    );
  }
  s.profile('#ffb32f', [x, 0.765, 0], [
    [-0.037, 0.057, 0.057],
    [0, 0.078, 0.078],
    [0.026, 0.072, 0.072],
    [0.048, 0.043, 0.043],
    [0.054, 0, 0],
  ], compact ? 8 : 12);
}

export function trough(compact: boolean) {
  const s = new Sculpt(5);
  for (const k of [-1, 1]) {
    s.box('#804132', [0, 0.301, k * 0.303], [1.209, 0.108, 0.022]);
    s.box('#d78441', [0, 0.364, k * 0.286], [1.218, 0.088, 0.096]);
    s.box('#a55a34', [k * 0.588, 0.373, 0], [0.103, 0.087, 0.665]);
    for (const z of [-0.313, 0.313]) {
      s.box(bronze, [k * 0.48, 0.226, z], [0.093, 0.399, 0.046]);
      s.box(brass, [k * 0.48, 0.398, z], [0.105, 0.072, 0.057]);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.4;
    daisy(s, x, ['#ff8294', '#fff3bb', '#fff9e2'][i], compact);
    for (const k of [-1, 1]) {
      const base: Point = [x + 0.079 * k, 0.409, k * 0.158];
      s.egg(leaf[i], base, [0.192, 0.104, 0.113], compact ? 4 : 7);
      spray(s, base, 0.821, i === 1 ? '#fff4bd' : '#ee6054', i * 0.89 + k, compact);
    }
    if (!compact || i === 1) {
      const top: Point = [x + 0.056, 0.491 + (i % 2) * 0.015, 0.014];
      s.rod(leaf[2], [x, 0.357, 0], top, 0.016, 0.011, 4);
      spray(s, top, 0.89, '#ff9261', i - 1, compact);
    }
  }
  return s.geometry();
}

/** A flowering vine trails across the fence top. The stems turn over
 * the top rail and hang on both sides. */
export function rambler(compact = false) {
  const s = new Sculpt(5);
  for (const k of [-1, 1]) {
    const vine = (i: number): Point => [k * 0.096 + 0.042 * Math.sin(i * 1.52), 0.062 - 0.014 * i * i, -0.52 * k + i * 0.111 * k];
    for (let i = 0; i < 8; i++) {
      const p = vine(i);
      if (i < 7) s.rod('#476332', p, vine(i + 1), 0.02, 0.013, 4);
      if (compact && i % 3 === 2) continue;
      spray(s, p, 0.92 - i * 0.031, i % 3 === 0 ? (k === 1 ? '#ff7b78' : '#fff3c2') : '', i * k, compact);
    }
  }
  return s.geometry();
}

/** Scroll bracket, copper hanging bowl, chain and trailing geraniums. */
export function basket(compact = false) {
  const s = new Sculpt(6);
  s.rod(bronze, [0, 2.978, 0], [0.639, 2.978, 0], 0.032);
  s.rod(brass, [0, 2.64, 0], [0.428, 2.978, 0], 0.024);
  s.egg(brass, [0.65, 2.978, 0], [0.06, 0.067, 0.06], 8);
  for (const h of [2.62, 2.961]) s.rod(brass, [0, h - 0.023, 0], [0, h + 0.023, 0], 0.101, 0.105, 10);
  const x = 0.546;
  s.profile(
    '#b45b32',
    [x, 1.98, 0],
    [
      [0, 0.111, 0.111],
      [0.05, 0.223, 0.223],
      [0.214, 0.313, 0.313],
      [0.255, 0.311, 0.311],
    ],
    12,
  );
  s.rod(brass, [x, 2.151, 0], [x, 2.193, 0], 0.322, 0.321, 12);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    s.rod(bronze, [x, 2.969, 0], [x + 0.31 * Math.cos(a), 2.187, 0.31 * Math.sin(a)], 0.009, 0.011, 4);
  }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4,
      r = 0.099 * Math.sqrt(i);
    const y = 2.383 - 0.012 * i - (i % 3 === 1 ? 0.087 : 0);
    spray(s, [x + r * Math.cos(a), y, r * Math.sin(a)], 0.923, i % 3 === 1 ? '' : i % 3 ? '#ffc999' : '#fc4e62', a, compact);
  }
  return s.geometry();
}

/** One shared cluster fills the planters and climbs over the angular
 * shrub cores in the distance meshes. The centre is left open for the core. */
export function shrub(compact: boolean) {
  const s = new Sculpt(5);
  const count = compact ? 11 : 22;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const h = (i / count) * 0.41 - 0.134;
    const r = Math.sqrt(0.303 ** 2 - h * h) * (0.862 + Math.sin(i * 1.357) * 0.145);
    const p: Point = [r * Math.cos(a), h, r * Math.sin(a)];
    spray(s, p, 0.935 + Math.sin(a * 2) * 0.18, i % 3 === 1 ? (i % 2 ? '#f5796f' : '#fff3bb') : '', -a, true);
  }
  return s.geometry();
}
