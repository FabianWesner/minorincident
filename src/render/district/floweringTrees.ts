import { InstancedMesh, type Material, Object3D, Sphere, Vector3 } from 'three';
import { Sculpt, type Point } from '../props/Sculpt';

const bark = '#75483a';
const green = ['#386344', '#388365', '#629343', '#9fb654', '#b6c66c'];
const blush = ['#f05061', '#fc8479', '#ffada0', '#ffe3bd', '#fff6cf'];

// Fold the blade about the midrib. Rotation around the flower normal
// spreads the bracts in their own plane, including those facing the street.
function blade(
  s: Sculpt,
  base: Point,
  yaw: number,
  tilt: number,
  spin: number,
  len: number,
  width: number,
  color: string,
  compact: boolean,
) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const c = Math.cos(tilt),
    t = Math.sin(tilt);
  const a = Math.cos(spin),
    b = Math.sin(spin);
  const point = (u: number, v: number, h: number): Point => {
    const f = (v * a + u * b) * len,
      g = (v * b - u * a) * len;
    return [base[0] + cy * f + sy * (t * h - c * g), base[1] + t * g + c * h, base[2] - sy * f + cy * (t * h - c * g)];
  };
  const row = (v: number, w: number, up: number): Point[] => {
    const x = w * width;
    const left = point(-x, v, up * len),
      right = point(x, v, up * len);
    return compact ? [left, right] : [left, point(0, v, (up - 0.095 * w) * len), right];
  };
  s.sheet(color, [row(0.02, 0.17, 0), row(0.587, 1, 0.144), row(1, 0.46, 0.249)], [0.6, 0.956, 1.14]);
}

function bloom(s: Sculpt, p: Point, yaw: number, tilt: number, r: number, color: string, compact: boolean) {
  for (let k = 0; k < 4; k++) {
    const angle = Math.PI * 0.5 * k + Math.sin(yaw * 2.7) * 0.4;
    blade(s, p, yaw, tilt, angle, r * (1.02 + 0.11 * Math.cos(yaw + k)), 0.452, color, compact);
  }
  if (!compact) s.egg('#ffbd39', p, [0.215 * r, 0.231 * r, 0.235 * r], 4);
}

/** A short run of evergreen ground cover. The rear roots sit inside the
 * existing hedge, the outer leaves droop over its faceted front edge. */
export function porchSpray(compact: boolean) {
  const s = new Sculpt(5);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const x = (i - 2) * 0.159;
    const y = 0.067 * Math.cos(a) + 0.112 * Math.sin(i * 0.95);
    const z = i % 2 ? 0.245 : 0.061;
    const p: Point = [x, y, z];
    s.egg(green[i % 3], p, [0.226, 0.148, 0.18], compact ? 4 : 5);
    for (let j = 0; j < (compact ? 3 : 6); j++) {
      const b = j * 2.4 + a;
      const tip: Point = [x + 0.116 * Math.sin(b), y + 0.073, z + 0.12 * Math.cos(b)];
      blade(s, tip, b, 0.45 + 0.414 * Math.sin(b), j + a, 0.237, 0.314, green[(i + j + 2) % 5], compact);
    }
    if (i === 1 || i === 4) bloom(s, [x, y + 0.172, z + 0.1], a, 0.74, 0.146, i === 1 ? blush[0] : blush[4], compact);
  }
  return s.geometry();
}

/** Side runs meet the two front returns at the corner. The coping stops
 * short of each newel, including on the short side of the porch. */
export function porchEdging(compact: boolean) {
  const s = new Sculpt();
  const run = (x: number, z: number, length: number, angle: number) => {
    const c = Math.cos(angle),
      d = Math.sin(angle);
    const block = (u: number, y: number, v: number, w: number, h: number, depth: number, tone: string) =>
      s.box(tone, [x + c * u + d * v, y, z - d * u + c * v], [w, h, depth], 0, angle);
    block(0, 0.257, 0, length, 0.502, 0.121, '#9f5941');
    block(0, 0.407, 0.066, length, 0.052, 0.015, '#693e37');
    const n = Math.round(length / 0.668);
    for (let i = 0; i < n; i++) {
      const step = length / n;
      const at = (i + 0.5) * step - length / 2;
      block(at, 0.497, 0.008, step - 0.009, 0.096, 0.181, i % 3 ? '#cd8359' : '#db9565');
      if (!compact) block(at, 0.268, 0.063, step - 0.012, 0.261, 0.013, i % 2 ? '#ad6946' : '#b56a47');
    }
  };
  for (const k of [-1, 1]) run(0.096, k * 3.766, 8.44, k < 0 ? Math.PI : 0);
  run(4.326, -2.938, 1.516, Math.PI / 2);
  run(4.326, 1.679, 4.034, Math.PI / 2);
  return s.geometry();
}

function bouquet(s: Sculpt, at: Point, i: number, compact: boolean, tree: boolean) {
  const count = compact ? 9 : 14;
  const phase = i * 1.728;
  const size = tree ? 0.99 + 0.158 * Math.sin(phase * 2.37) : 0.679;
  const k = tree ? 1 : 0;
  // A low dark centre carries the blossom mass from a distance, with
  // gaps between the irregular sprays and smaller bright flowers on top.
  s.egg(tree ? '#b54a56' : '#255745', at, [0.274 * size, 0.198 * size, 0.269 * size], 6);
  for (let j = 0; j < count; j++) {
    const angle = phase + j * 2.4;
    const h = (j + 0.37) / count;
    const d = size * (0.142 + 0.139 * (1 - h) + 0.056 * Math.sin(angle * 5.7));
    const x = at[0] + d * Math.sin(angle),
      z = at[2] + d * Math.cos(angle);
    const y = at[1] + size * (0.32 * h - 0.091 + 0.052 * Math.cos(angle));
    const p: Point = [x, y, z];
    const tilt = 0.28 + 1.184 * (1 - h);
    const scale = size * (0.181 + 0.036 * Math.cos(angle * 5));
    const leaf = green[(i + j) % 5];
    if (!compact || j % 3 === 0) blade(s, p, angle, tilt, -0.678, scale * 1.51, 0.35, leaf, compact);
    if (h < 0.24 || (!tree && j % 3 === 0)) {
      blade(s, p, angle, tilt, 0.73, scale * 1.32, 0.37, leaf, compact);
      continue;
    }
    const tone = Math.max(0, Math.min(4, Math.floor(h * 3.06) + ((i + j) % 3) - k));
    bloom(s, p, angle, tilt, scale, blush[tone], compact);
  }
}

/** Groups of geraniums spill over the lip facing the station apron.
 * Let the original taller weeds show through in the gaps. */
export function borderFlowers(s: Sculpt, cx: number, cz: number, side: number, length: number, compact: boolean) {
  const count = Math.round(length / 0.274);
  for (let j = 0; j < count; j++) {
    const a = j * 2.4 + side * 0.75;
    const x = cx + ((j + 0.5) / count - 0.5) * (length - 0.124);
    const z = cz - side * (0.079 + 0.089 * Math.sin(a * 2.17));
    const y = 0.719 + 0.068 * Math.cos(a * 0.66);
    if ((j + side + 1) % 4 === 1) bouquet(s, [x, y + 0.04, z], j, compact, false);
    else {
      s.egg(green[j % 3], [x, y, z], [0.193, 0.104, 0.152], compact ? 4 : 6);
      for (let i = 0; i < (compact ? 5 : 10); i++) {
        const yaw = i * 2.4 + a;
        const p: Point = [x + 0.084 * Math.sin(yaw), y + 0.05, z + 0.132 * Math.cos(yaw)];
        blade(s, p, yaw, 0.79, yaw + 2.3, 0.153, 0.371, green[(j + i) % 5], compact);
      }
    }
    if (!compact && j % 3 === 1) {
      for (let i = 0; i < 4; i++) {
        const p: Point = [x + 0.048 * Math.cos(i * 2), 0.684 - i * 0.067, cz - side * 0.3];
        blade(s, p, side < 0 ? 0 : Math.PI, 1.56, i % 2 ? -0.624 : 3.772, 0.127, 0.373, green[i], compact);
      }
    }
  }
}

/** Short spreading crown with bent limbs and clusters of four bracts. */
export function dogwood(compact: boolean) {
  const s = new Sculpt(6);
  s.profile(
    bark,
    [0, 0, 0],
    [
      [0, 0.222, 0.231],
      [0.47, 0.137, 0.12],
      [1.052, 0.101, 0.109, -0.13],
      [1.85, 0.087, 0.07, 0.041],
      [2.872, 0.037, 0.039, 0.249],
    ],
    10,
  );
  for (let i = 0; i < 9; i++) {
    const a = 2.4 * i;
    const h = 1.99 + i * 0.177;
    const r = 1.199 - 0.087 * i;
    const joint: Point = [Math.cos(a) * r * 0.657, h - 0.439, Math.sin(a) * r * 0.598];
    s.rod(bark, [-0.032 + 0.019 * i, h - 0.959, 0], joint, 0.072, 0.054, 6);
    for (let j = 0; j < 4; j++) {
      const t = a + Math.sin(j * 2.627 + i * 3.047) * 0.508;
      const radius = r + 0.331 * Math.sin(i + j * 3.89);
      const tip: Point = [Math.cos(t) * radius, h + 0.216 * Math.sin(t * 7.231 + j), Math.sin(t) * radius];
      s.rod(bark, joint, tip, 0.042, 0.016, 5);
      bouquet(s, tip, i * 4 + j, compact, true);
    }
    const x = Math.sin(a),
      z = Math.cos(a);
    s.rod(bark, [0.074 * x, 0.289, 0.074 * z], [0.41 * x, 0.035, 0.43 * z], 0.081, 0.025, 5);
    for (let j = 0; j < 4; j++) {
      blade(s, [0.183 * x, 0.021, 0.199 * z], a, 0.84, -1.47 + 0.727 * j, 0.287, 0.35, green[(i + j) % 5], compact);
    }
  }
  return s;
}

// Planted directly over the original box at each street-side table.
export function windowBox(compact: boolean) {
  const s = new Sculpt(6);
  for (let i = 0; i < 7; i++) {
    const p: Point = [0.194 + 0.093 * Math.sin(i * 1.628), 1.141 + 0.057 * Math.cos(i * 2.84), -0.37 + i * 0.123];
    bouquet(s, p, i, compact, false);
  }
  for (const z of [-0.372, -0.12, 0.212, 0.348]) {
    for (let i = 0; i < 6; i++) {
      const x = 0.35 + 0.021 * Math.sin(z + i * 1.35);
      const y = 1.144 - i * 0.099;
      const p: Point = [x, y, z + 0.03 * Math.sin(i + z)];
      blade(s, p, 1.482, 1.322, i % 2 ? -0.25 : 3.37, 0.124, 0.377, green[i % 5], compact);
    }
  }
  return s;
}

/** One shared mesh on a fixed clock. Each bract flutters around a
 * downwind path with a short lift when it tumbles broadside. */
export function driftingPetals(material: Material, compact: boolean) {
  const shape = new Sculpt(5);
  shape.profile(
    '#ffc2ae',
    [0, 0, 0],
    [
      [-0.043, 0, 0],
      [0.008, 0.031, 0.009],
      [0.034, 0.024, 0.01, 0.004, 0.006],
      [0.046, 0, 0, 0.009, 0.012],
    ],
    5,
  );
  const object = new InstancedMesh(shape.geometry(), material, compact ? 9 : 17);
  object.boundingSphere = new Sphere(new Vector3(1.7, 1.8, 1), 4.88);
  const p = new Object3D();
  const update = (time: number) => {
    for (let i = 0; i < object.count; i++) {
      const a = i * 2.4;
      const t = (time * (0.186 + 0.047 * Math.sin(3.21 * i)) + 0.618 * i) % 1;
      const phase = t * 19.63 + a;
      const gust = Math.sin(t * 7.091 + i * 0.425);
      const h = 2.718 + 0.491 * Math.cos(i * 1.711);
      p.position.set(
        4.231 * t + 0.904 * Math.sin(a) + 0.343 * gust + 0.188 * Math.sin(phase),
        h * (1 - t * t * 0.174 - t * 0.826) + 0.249 + 0.096 * Math.cos(phase * 1.256),
        2.934 * t + 0.858 * Math.cos(a) - 0.407 * gust + 0.139 * Math.cos(phase),
      );
      p.rotation.set(phase, 0.818 * phase + a, 1.644 + 0.793 * Math.cos(phase * 0.821));
      p.scale.setScalar((0.89 + 0.296 * Math.cos(i * 1.41)) * Math.min(1, t * 13, (1 - t) * 9));
      p.updateMatrix();
      object.setMatrixAt(i, p.matrix);
    }
    object.instanceMatrix.needsUpdate = true;
  };
  return { object, update };
}

// The three plants in each terrace bed are at different heights. The
// rose canes emerge through the crowns and run along a cedar espalier.
export function roseScreen(compact: boolean, side: number) {
  const s = new Sculpt(6);
  const cedar = '#ad6139',
    top = '#e59a50',
    enamel = '#185955';
  for (const z of [-2.014, -0.65, 0.705, 2.014]) {
    const h = z < -1 ? 2.52 : 2.976;
    s.box(cedar, [0, (h + 0.28) * 0.5, z], [0.155, h - 0.28, 0.135]);
    s.box(enamel, [0, 0.528, z], [0.202, 0.51, 0.18]);
    s.box(top, [0, h, z], [0.214, 0.082, 0.192]);
    s.box(enamel, [0, h - 0.137, z], [0.171, 0.084, 0.151]);
    if (!compact) s.egg('#ffbd56', [0, h + 0.095, z], [0.078, 0.119, 0.078], 8);
  }
  for (const height of [0.655, 1.158, 1.72, 2.273, 2.819]) {
    const run = height < 2.8 ? 4.305 : 2.899;
    s.box(top, [0.099, height, 2.151 - run * 0.5], [0.075, 0.081, run]);
  }
  // Flat battens make a diagonal lattice behind the rounded leaves.
  if (!compact)
    for (let i = 0; i < 5; i++) {
      const z = -2.004 + i * 0.77;
      for (let j = 0; j < 2; j++)
        for (const k of [-1, 1]) {
          const x = -0.08 + k * 0.025;
          const a = 0.688 + j * 0.8;
          s.rod(cedar, [x, a, z + 0.36 - k * 0.364], [x, a + 0.816, z + 0.36 + k * 0.364], 0.042, 0.042, 4);
        }
    }
  // Smaller shoots come out of the side towards the tables.
  for (const [i, z] of [-1.445, -0.096, 1.483].entries()) {
    const reach = i === 0 ? 2.269 : 2.85;
    for (const k of [-1, 1]) {
      let joint: Point = [0.178, 0.274, z];
      const count = compact ? 5 : 9;
      for (let j = 1; j <= count; j++) {
        const t = j / count;
        const phase = 2.4 * j + 2.873 * i + side;
        const next: Point = [
          0.492 + 0.286 * Math.sin(2.87 * t) + 0.137 * Math.cos(phase),
          0.28 + t * (reach - 0.258) + 0.078 * Math.sin(phase),
          z + k * (0.181 + t * 0.339 + 0.117 * Math.sin(phase)),
        ];
        s.rod(j === 1 ? bark : '#527231', joint, next, j === 1 ? 0.078 : 0.034, 0.026, compact ? 4 : 6);
        joint = next;
        const yaw = 1.617 + 0.516 * Math.sin(phase);
        const tilt = 1.484 - 0.916 * t + 0.327 * Math.cos(phase * 1.1);
        for (let l = 0; l < (compact ? 3 : 6); l++) {
          const spin = phase + l * 2.399;
          blade(
            s,
            next,
            yaw,
            tilt,
            spin,
            0.171 + 0.147 * (0.5 + 0.5 * Math.sin(spin * 1.399)),
            0.426,
            green[(i + j + l) % green.length],
            compact,
          );
        }
        if ((i + j + k) % 3 === 0 || j === count) {
          const flower: Point = [next[0] + 0.087, next[1] + 0.119, next[2] + k * 0.049];
          s.rod('#5e8237', next, flower, 0.014, 0.009, 4);
          const radius = 0.154 + 0.041 * Math.sin(phase);
          const hue = (i + j) % 3 === 1 ? 1 : 4;
          bloom(s, flower, yaw, tilt, radius, blush[hue], compact);
          if (!compact) {
            bloom(s, [flower[0] + 0.028, flower[1] + 0.041, flower[2]], yaw + 0.423, tilt + 0.062, radius * 0.592, blush[hue - 1], false);
          }
        }
      }
    }
    const p: Point = [1.369, 0.866 + 0.041 * Math.cos(z), z];
    s.rod(bark, [1.348, 0.272, z], p, 0.079, 0.038, 6);
    bouquet(s, p, i + 5 + side, compact, false);
  }
  return s;
}

/** Irregular whorls on the two small conifers beside the bungalow.
 * Each bough has a ridge that catches the same morning key as the roof. */
export function cypress(compact: boolean) {
  const s = new Sculpt(6);
  const tones = ['#245846', '#337348', '#568638', '#6c9a48', '#97b854'];
  for (let j = 0; j < 8; j++) {
    const n = (compact ? 7 : 10) - Math.floor(j * 0.42);
    const y = 0.429 + j * 0.247;
    const r = 0.543 - j * 0.054;
    for (let i = 0; i < n; i++) {
      const t = (i * Math.PI * 2) / n + j * 0.436;
      const length = r * (0.945 + Math.cos(t * 3.18) * 0.111);
      const h = Math.sin(i * 3.27 + j) * 0.064;
      const index = Math.floor((j + 1) * 0.269) + (i % 3);
      const tip: Point = [Math.cos(t) * length, y + h, Math.sin(t) * length];
      const root = (d: number): Point => [length * 0.132 * Math.cos(t + d), y + 0.324, length * 0.132 * Math.sin(t + d)];
      const lobe = (d: number): Point => [length * 0.959 * Math.cos(t + d), y + h + 0.038, length * 0.959 * Math.sin(t + d)];
      const a = Math.min(0.784, (i % 2 ? 4.2 : 3.78) / n);
      const point = (angle: number, rise: number): Point => [
        length * Math.cos(t + angle) * 0.679,
        y + 0.079 + h * 0.7 + rise,
        length * Math.sin(t + angle) * 0.679,
      ];
      const mid = point(0, 0.121);
      const left = point(-a, -0.014),
        right = point(a, 0);
      s.sheet(
        tones[index],
        [
          [root(-a), root(0), root(a)],
          [left, mid, right],
          [lobe(-a * 0.65), tip, lobe(a * 0.65)],
        ],
        [0.535, 0.932, 1.073],
      );
      if (!compact && j < 6) {
        const base = point(-0.02, 0.089);
        blade(s, base, Math.PI * 0.5 - t, 1.165, i % 2 ? 0.503 : 2.673, length * 0.489, 0.376, tones[Math.min(index + 1, 4)], true);
      }
    }
  }
  return s.geometry();
}
