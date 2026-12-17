import type { Placement } from '../../../content/districts/types';
import { crossing } from '../../../content/districts/crossing';
import { Rng } from '../../../core/Rng';
import { lineDistance } from '../../../render/NightAccents';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { channelX } from '../../../render/district/crossingSite/creek';

const paving = ['#928879', '#a7a08d', '#9e9989', '#807c74'];
const dryGrass = ['#998543', '#bea352', '#8e6931', '#8d8339'];
const wetGrass = ['#62773e', '#88a543', '#b3ac4b', '#719055'];
const floor = 0.021,
  cellStride = 100;
const vergeGap = (x: number, z: number) => Math.min(...crossing.routes.map(r => lineDistance([x, z], r.points) - r.width / 2));

function border(s: Sculpt, x: number, z: number, rand: Rng, low: boolean) {
  const blade = z > 110 || z < -170 ? wetGrass : dryGrass;
  const n = low ? 5 : 9;
  for (let i = 0; i < n; i++) {
    const a = 2.4 * i;
    const dx = Math.cos(a),
      dz = Math.sin(a);
    const h = 0.143 + rand.next() * 0.437;
    const u = x + 0.347 * dx,
      v = z + 0.347 * dz;
    const reach = h * 0.78;
    const tip: Point = [u + reach * dx, h, v + reach * dz];
    const end: Point = [tip[0] - 0.022 * dz, h, tip[2] + 0.022 * dx];
    const left: Point = [u + 0.108 * dz, 0.016, v - 0.108 * dx];
    const right: Point = [u - 0.108 * dz, 0.016, v + 0.108 * dx];
    s.sheet(
      blade[i % 4],
      [
        [left, right],
        [tip, end],
      ],
      [0.44, 1.24],
    );
    s.sheet(
      blade[i % 4],
      [
        [right, left],
        [end, tip],
      ],
      [0.39, 1.07],
    );
  }
  if (rand.next() < 0.44) {
    for (let i = 0; i < 3; i++) {
      const u = x + 0.11 * i,
        v = z + Math.sin(i) * 0.28;
      s.rod(blade[i], [x, 0.036, z], [u, 0.35 + i * 0.03, v], 0.025, 0.014, 4);
      s.egg(i === 1 ? '#e26f43' : '#e9b848', [u, 0.34 + i * 0.03, v], [0.122, 0.086, 0.092], 5);
    }
  }
}

function treeBed(s: Sculpt, x: number, z: number, rand: Rng, low: boolean) {
  const r = 0.73 + rand.next() * 0.78;
  s.profile(
    '#605141',
    [x, 0, z],
    [
      [-0.04, r, r * 0.79],
      [0.036, r * 0.86, r * 0.68],
      [0.107, r * 0.39, r * 0.32],
    ],
    7,
  );
  for (let i = 0; i < 6; i++) {
    const u = x + Math.sin(i) * r,
      v = z + Math.cos(i) * r * 0.85;
    const size = 0.081 + rand.next() * 0.158;
    if (i === 2 || (i === 4 && !low)) border(s, u, v, rand, low);
    else
      s.profile(
        i % 2 ? '#766964' : '#98826a',
        [u, 0, v],
        [
          [0, size * 1.3, size],
          [size * 0.63, size * 0.63, size * 0.52],
        ],
        5,
      );
  }
}

// On the northern road both businesses face away from the evacuation
// lane. Their service entrances face the traffic at the back of each lot.
export function serviceFront(p: Placement) {
  const fuel = p.assetId === 'bld.gas-station';
  if (!fuel && p.assetId !== 'bld.joes-diner') return;
  const [x, , z] = p.position;
  const face = z + (fuel ? 5.15 : 3.47);
  return { x, z: face, fuel, lamps: fuel ? [-4.36, 0, 4.36] : [-3, -1.5, 0, 1.5, 3], height: fuel ? 3.11 : 2.646 };
}

function serviceGarage(s: Sculpt, x: number, z: number) {
  const red = '#bd422e',
    stone = '#d6ceac',
    zinc = '#65757b',
    shade = '#212e38';
  for (let i = 0; i < 3; i++) {
    const u = x + (i - 1) * 3.11;
    s.box(shade, [u, 1.54, z], [2.978, 2.911, 0.146]);
    for (let row = 0; row < 8; row++) {
      const y = 0.326 + row * 0.334;
      s.box(row === 4 ? '#d39352' : row === 1 ? red : row % 2 ? zinc : '#7c9393', [u, y, z + 0.09], [2.757, 0.3, 0.071]);
      if (row === 4) for (let k = -1; k <= 1; k++) s.box(shade, [u + 0.709 * k, y, z + 0.14], [0.063, 0.31, 0.06]);
    }
    for (const k of [-1, 1]) s.box(stone, [u + 1.481 * k, 1.54, z + 0.089], [0.128, 2.982, 0.147]);
    s.box(shade, [u, 0.538, z + 0.168], [0.57, 0.087, 0.065]);
  }
  s.box(red, [x, 3.519, z], [10.23, 0.777, 0.38]);
  for (const height of [3.19, 3.852]) s.box(stone, [x, height, z + 0.16], [10.27, 0.064, 0.136]);
  // Raised louvres on the flat office roof.
  for (const u of [x - 2.95, x + 2.95]) {
    s.box(zinc, [u, 4.168, z - 1.812], [1.68, 0.56, 1.606], 0.092);
    for (let j = 0; j < 7; j++) s.box(shade, [u, 4.459, z - 2.394 + j * 0.195], [1.374, 0.076, 0.106]);
    s.rod(zinc, [u, 4.108, z - 2.5], [u, 4.108, z - 3.579], 0.164);
  }
  for (const k of [-1, 1]) {
    s.box(stone, [x + k * 4.86, 1.965, z - 1.922], [0.166, 3.461, 3.624]);
    s.box(red, [x + k * 4.981, 1.34, z - 1.944], [0.121, 0.47, 3.61]);
  }
}
function apron(s: Sculpt, p: Placement, r: Rng, low: boolean) {
  const front = serviceFront(p);
  if (front) {
    if (front.fuel) serviceGarage(s, front.x, front.z);
    for (const dx of front.lamps) s.box('#e6be65', [front.x + dx, front.height, front.z + 0.096], [0.42, 0.141, 0.233], 0.038);
  }
  const { min, max } = p.visualAabb;
  const x = (min[0] + max[0]) / 2,
    z = (min[2] + max[2]) / 2;
  const house = p.assetId.startsWith('bld.house-') || p.assetId === 'bld.shed';
  const w = (max[0] - min[0]) / 2,
    d = (max[2] - min[2]) / 2;
  const tile = (u: number, v: number, a: number, b: number) => {
    s.box(paving[Math.floor(r.next() * 4)], [u, floor, v], [a, 0.044, b]);
  };
  // Follow the four walls, with irregular soil behind the garden paths.
  for (const k of [-1, 1]) {
    const cols = Math.ceil(w * 1.6),
      rows = Math.ceil(d * 1.6),
      run = (2 * w) / cols;
    const edge = d + 0.571;
    for (let j = 0; j < cols; j++) {
      const u = x + (j + 0.5) * run - w;
      tile(u, z + edge * k, run - 0.037, 1.138);
      if (j % 2 === 0 && Math.abs(u - x) > 1.3) border(s, u, z + (edge + 0.863) * k, r, low);
    }
    for (let j = 0; j < rows; j++) {
      const v = z + ((j + 0.5) * 2 * d) / rows - d;
      if (house && j % 2 === 0) border(s, x + k * (w + 0.62), v, r, low);
      else tile(x + k * (w + 0.56), v, 1.1, (2 * d) / rows - 0.032);
    }
  }
  const k = z < 0 ? 1 : -1;
  if (house) {
    for (let i = 0; i < 8; i++) {
      const v = z + k * (d + 1.62 + i * 0.742);
      if (vergeGap(x, v) < 1) break;
      tile(x + r.next() * 0.116, v, 1.075 + r.next() * 0.164, 0.58 + r.next() * 0.082);
    }
    return;
  }
  const entrance = z + k * (d + 1.17);
  if (vergeGap(x, entrance + k * 3) < 3) return;
  const width = 2 * w + 2;
  const n = Math.max(2, Math.floor(width / 3.3));
  for (let i = 0; i < n; i++) {
    const bay = width / n,
      u = x - width / 2 + (i + 0.5) * bay;
    s.box(i % 2 ? '#45454b' : '#4e4b54', [u, floor, entrance + 3 * k], [bay - 0.02, 0.029, 6]);
    s.box('#cec190', [u - bay * 0.5, 0.046, entrance + 3 * k], [0.114, 0.012, 5.46]);
    s.box('#dec282', [u, 0.068, entrance + k * 0.589], [1.68, 0.083, 0.237]);
    for (const dir of [-1, 1]) s.box('#272936', [u + dir * 0.798, 0.041, entrance + 3.68 * k], [0.201, 0.01, 2.1 + r.next()]);
  }
}

// Keep the large fields culled in the same geographic cells as the
// authored props. Never plant on the active road or the river islets.
export function farmyards(placements: readonly Placement[], low: boolean) {
  const patches = new Map<number, Sculpt>();
  const size = crossing.chunkSize;
  for (const p of placements) {
    const [x, , z] = p.position;
    const tree = p.assetId === 'prop.tree';
    if (!(tree || p.assetId.startsWith('bld.'))) continue;
    if ((Math.abs(x - channelX) < 9 && Math.abs(z) < 92) || vergeGap(x, z) < 1.9) continue;
    const key = Math.floor(x / size) * cellStride + Math.floor(z / size);
    const s = patches.get(key) ?? new Sculpt(6);
    patches.set(key, s);
    const r = new Rng(527, p.id);
    if (tree) treeBed(s, x, z, r, low);
    else apron(s, p, r, low);
  }
  return patches.values();
}
