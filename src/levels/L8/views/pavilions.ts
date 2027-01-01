import { channelCenter, channelWidth, halfDeck } from '../shallows';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { palette as p } from '../../../data/palette';
import { rosette, rock } from './planting';

const sides = [-1, 1];
const trim = p.backpackTealDark,
  pine = p.woodWarm,
  teak = p.hairChestnut,
  stone = p.khakiLight;

export function lantern(s: Sculpt, x: number, y: number, z: number) {
  s.profile(
    trim,
    [x, y, z],
    [
      [0, 0.221, 0.221],
      [0.135, 0.3, 0.3],
      [0.189, 0.292, 0.292],
    ],
    6,
  );
  s.profile(
    p.windowGlow,
    [x, y, z],
    [
      [0.171, 0.209, 0.209],
      [0.613, 0.243, 0.243],
    ],
    6,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      dx = Math.cos(a),
      dz = Math.sin(a);
    s.rod(trim, [x + dx * 0.208, y + 0.15, z + dz * 0.208], [x + dx * 0.245, y + 0.617, z + dz * 0.245], 0.027, 0.023, 4);
  }
  s.profile(
    trim,
    [x, y, z],
    [
      [0.594, 0.349, 0.349],
      [0.669, 0.339, 0.339],
      [0.802, 0.099, 0.099],
    ],
    6,
  );
  s.egg(p.mustardLight, [x, y + 0.818, z], [0.079, 0.102, 0.079], 6);
}

// A carved cub peeks over the trailhead. Keep the two paws clear of type.
function cub(s: Sculpt) {
  const centre: Point = [0, 3.151, 0.044];
  s.egg(teak, centre, [0.95, 0.91, 0.405], 12);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    s.egg(i % 2 ? p.hairCopper : p.hairChestnut, [Math.cos(a) * 0.731, 3.151 + 0.717 * Math.sin(a), 0.143], [0.321, 0.326, 0.383], 8);
  }
  s.egg(p.corgiOrangeLight, [0, 3.18, 0.37], [0.762, 0.674, 0.512], 12);
  for (const k of sides) {
    s.egg(p.corgiOrange, [k * 0.613, 3.638, 0.45], [0.213, 0.216, 0.135], 9);
    s.egg(teak, [k * 0.636, 3.658, 0.561], [0.111, 0.108, 0.053], 7);
    s.egg(p.eyeBrown, [k * 0.334, 3.227, 0.828], [0.09, 0.127, 0.072], 8);
    s.egg(p.picketWhite, [k * 0.334 - 0.017, 3.269, 0.887], [0.03, 0.04, 0.021], 6);
    s.egg(p.khakiLight, [k * 0.16, 3.023, 0.826], [0.235, 0.197, 0.138], 9);
    s.egg(p.mustardLight, [k * 0.653, 2.533, 0.29], [0.238, 0.177, 0.216], 9);
    for (let i = -1; i <= 1; i++) s.egg(p.corgiOrangeLight, [k * 0.653 + i * 0.121, 2.479, 0.414], [0.079, 0.089, 0.092], 6);
  }
  s.egg(p.eyeBrown, [0, 3.121, 0.944], [0.136, 0.084, 0.093], 9);
}

/** Timber information panel with turned feet, plated crest and bed. */
export function placard(low: boolean, mascot: boolean) {
  const s = new Sculpt(low ? 6 : 9);
  if (mascot) cub(s);
  for (const k of sides) {
    const x = k * 1.436;
    s.rod(pine, [x, 0.14, 0], [x, 2.748, 0], 0.14, 0.11, 8);
    s.box(stone, [x, 0.34, 0], [0.524, 0.671, 0.49], 0.036);
    s.box(p.khaki, [x, 0.684, 0], [0.585, 0.13, 0.551]);
    s.box(trim, [x, 2.401, 0], [0.386, 0.283, 0.377]);
    lantern(s, x, 2.53, 0);
    rosette(s, x * 0.764, 0.11, 0.286, 0.617, false, true);
  }
  s.box(teak, [0, 1.598, 0], [2.861, 1.497, 0.33], 0.09);
  for (const y of [0.804, 2.383]) s.box(pine, [0, y, 0], [3.209, 0.151, 0.488]);
  for (let i = -2; i <= 2; i++) rock(s, i * 0.417, 0.237, 0.383, 0.369, i % 2 ? p.apronSage : p.khaki);
  return s;
}

// Pennants are part of the booth batch. Stay inside the tested eaves.
function pennants(s: Sculpt) {
  const high = 4.77;
  const span = 1.77;
  for (const k of sides) {
    s.rod(teak, [span * k, 3.42, 0], [span * k, high, 0], 0.058, 0.049, 6);
    s.egg(p.mustardLight, [span * k, high, 0], [0.107, 0.128, 0.107], 6);
  }
  const colours = [p.tealLight, p.mustardLight, p.corgiPink, p.bandage];
  const count = 7;
  const tie = (i: number): Point => [span * ((2 * i) / count - 1), high - 0.41 * Math.sin((i * Math.PI) / count), 0];
  for (let i = 0; i < count; i++) {
    const a = tie(i),
      b = tie(i + 1);
    s.rod(trim, a, b, 0.021, 0.021, 4);
    const x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    const rows: Point[][] = [
      [a, b],
      [
        [x - 0.032, y - 0.53, 0.13],
        [x + 0.032, y - 0.53, 0.13],
      ],
    ];
    s.sheet(colours[i % colours.length], rows, [1.18, 0.95]);
    s.sheet(
      colours[i % colours.length],
      rows.map(row => row.reverse()),
      [1.18, 0.95],
    );
  }
}

export function kiosk(low: boolean) {
  const s = new Sculpt(low ? 6 : 9);
  pennants(s);
  s.box(teak, [0, 0.72, 0], [3.48, 1.44, 2.442], 0.06);
  for (const k of sides) {
    s.box(pine, [0, 0.813, k * 1.243], [3.393, 1.178, 0.09]);
    for (let i = -4; i <= 4; i++) s.box(i % 2 ? p.woodWarm : p.hairCopper, [i * 0.333, 0.834, k * 1.314], [0.309, 1.06, 0.105]);
    s.box(trim, [0, 1.443, k * 1.35], [3.701, 0.145, 0.466]);
    for (const j of sides) {
      s.box(teak, [1.557 * k, 1.421, 1.153 * j], [0.17, 2.836, 0.17]);
      s.rod(stone, [1.55 * k, 2.026, 1.144 * j], [0.962 * k, 2.704, j * 1.144], 0.064, 0.06, 5);
    }
    s.box(trim, [k * 1.673, 2.011, 0], [0.104, 1.204, 2.279]);
    rosette(s, 1.737 * k, 0.21, 1.377, 0.66, false, true);
  }
  s.box(trim, [0, 2.709, 0], [4.208, 0.258, 3.719]);
  for (let i = -4; i <= 4; i++) {
    const x = 0.453 * i;
    const c = i % 2 ? p.mustardLight : p.survivorRed;
    for (const k of sides) {
      const rows: Point[][] = [
        [0, 3.48],
        [0.917, 3.056],
        [1.474, 2.936],
        [1.921, 2.809],
        [1.945, 2.589],
      ].map(([u, h]) => [
        [-0.227 + x, h, k * u],
        [0.227 + x, h, k * u],
      ]);
      if (k > 0) for (const row of rows) row.reverse();
      s.sheet(c, rows, [1.07, 1, 0.95, 0.93, 0.87]);
      s.box(c, [x, 2.576, 1.945 * k], [0.451, 0.168, 0.066], 0.047);
    }
  }
  s.rod(pine, [-2.211, 3.461, 0], [2.211, 3.461, 0], 0.088, 0.088, 7);
  for (const x of [-1.22, 1.22]) lantern(s, x, 1.564, 1.269);
  for (let i = 0; i < 7; i++) s.box(i % 2 ? p.tealLight : stone, [0.204 * (i - 3), 1.713, 1.263], [0.181, 0.42, 0.222], 0.017);
  return s;
}

export function house(low: boolean) {
  const s = new Sculpt(low ? 6 : 9);
  // Gorilla den. Broken keeper door and high side panes follow the three returns.
  s.box(teak, [0, 1.72, -3.93], [9.2, 3.44, 0.32]);
  s.box(pine, [-4.416, 1.71, 0], [0.36, 3.42, 8.19]);
  s.box(pine, [-1.2, 1.71, 4], [6.8, 3.42, 0.34]);
  s.box(pine, [4, 1.71, 4], [0.6, 3.42, 0.34]);
  for (let i = 0; i < 17; i++) {
    const x = -4.342 + i * 0.378;
    s.box(i % 3 === 0 ? p.hairCopper : teak, [x, 1.557, 4.189], [0.353, 2.884, 0.091]);
  }
  s.box(trim, [-1.413, 2.352, 4.254], [3.647, 1.424, 0.17]);
  for (let j = 0; j < 7; j++) {
    s.box(j === 4 ? p.hairShadow : p.tealLight, [-2.888 + j * 0.493, 2.344, 4.351], [0.428, 1.163, 0.086]);
  }
  s.box(stone, [-1.413, 1.701, 4.422], [3.741, 0.133, 0.344]);
  for (const x of [-4.33, 2.04, 3.962]) s.box(stone, [x, 1.768, 4.109], [0.3, 3.465, 0.519]);
  s.box(trim, [0, 3.386, 4.1], [9.2, 0.405, 0.693]);
  s.box(pine, [0, 3.563, 0], [9.719, 0.267, 9.034]);
  s.box(trim, [0, 3.756, 0], [9.894, 0.234, 9.118]);
  for (let i = -6; i <= 6; i++) s.box(p.tealLight, [0.733 * i, 3.875, 0], [0.057, 0.115, 9.026]);
  s.box(teak, [4.786, 0.198, 5.896], [1.569, 0.161, 2.329], 0.06, -0.18);
  for (const k of sides) s.box(pine, [4.786 + 0.127 * k, 0.296, 5.896 + 0.7 * k], [1.622, 0.092, 0.183], 0, -0.18);
  for (let j = 0; j < 8; j++) rosette(s, -4.58 + 1.231 * j, 3.791, -3.76, 0.859 + 0.382 * Math.cos(j), false, j % 3 === 1);
  return s;
}

// The fence pairs leave eight metres for a shallow rock channel.
// Keep the full six-metre gate span open, with no railing across its sides.
export function moat(low: boolean) {
  const s = new Sculpt(low ? 6 : 9);

  const water: Point[][] = [],
    shimmer: number[] = [];
  for (let i = 0; i <= 80; i++) {
    const z = (i - 40) * 0.331,
      center = channelCenter(z);
    const halfWidth = channelWidth(z);
    water.push([1, 0.47, 0, -0.47, -1].map(k => [center + halfWidth * k, 0.062, z]));
    shimmer.push(1.047 + 0.196 * Math.sin(1.78 * i));
    if (Math.abs(z) < halfDeck) continue;
    for (const k of sides) {
      const x = center + k * halfWidth;
      if (i % 2 === 0) rock(s, x, z, 0.427 + 0.196 * Math.cos(z * 4), 0.287 + 0.178 * Math.cos(z * 2), i % 4 ? p.apronSage : p.khaki);
      if (i % 5 === 0) rosette(s, x + k * 0.274, 0.074, z, 0.548 + 0.224 * Math.cos(i), false, i % 3 === 0);
      for (let j = 0; j < 3; j++) {
        const d = halfWidth * (0.093 + 0.672 * Math.abs(Math.sin(5.12 * i + j + 0.12 * k)));
        const ink = j === 0 && i % 3 === 0 ? p.mustardLight : i % 2 ? p.tealLight : p.tealDark;
        s.box(ink, [center + d * k, 0.071, z - 0.11 * j], [0.047, 0.008, 0.28 + 0.216 * Math.sin(i + j)], 0, 0.4 * Math.sin(i * 2.35));
      }
    }
  }
  s.sheet(p.backpackTeal, water, shimmer);
  s.box(teak, [0, 0.08, 0], [7.98, 0.089, halfDeck * 2]);
  for (let i = -11; i <= 11; i++) {
    const x = i * 0.346;
    s.box(i % 4 ? pine : p.khaki, [x, 0.144, 0], [0.328, 0.055, halfDeck * 2 - 0.055]);
    for (const k of sides) {
      const z = k * (halfDeck - 0.219);
      s.box(trim, [x, 0.178, z], [0.328, 0.019, 0.174]);
      s.egg(p.mustardLight, [x, 0.19, z], [0.046, 0.018, 0.046], 5);
    }
  }
  for (const z of [-3.23, 3.23])
    for (const x of [-3.717, 3.717]) {
      // Mount the lantern at deck height, below the sightline of someone crossing beside it.
      s.rod(teak, [x, 0.063, z], [x, 0.198, z], 0.163, 0.125, 7);
      lantern(s, x, 0.17, z);
    }
  return s;
}

export function wall(length: number) {
  const s = new Sculpt();
  const bays = Math.ceil(length / 5.5),
    pitch = length / bays;
  s.box(p.hairShadow, [0, 1.97, 0], [length, 3.93, 0.783]);
  s.box(stone, [0, 3.975, 0], [length, 0.155, 0.98]);
  s.box(trim, [0, 0.29, 0], [length, 0.57, 0.97]);
  for (let i = 0; i <= bays; i++) {
    const x = -length * 0.5 + i * pitch;
    s.box(p.brick, [x, 2.11, 0], [0.807, 4.215, 1.003]);
    s.box(p.khaki, [x, 3.9, 0], [0.935, 0.216, 1.098]);
    s.box(stone, [x, 4.236, 0], [1.023, 0.166, 1.235]);
    if (i === bays) continue;
    const opening = pitch - 0.83;
    const seam = 0.027;
    for (let j = 0; j < 9; j++) {
      const count = j % 2 ? 4 : 3,
        width = opening / count;
      for (let piece = 0; piece < count; piece++) {
        const at = x + 0.415 + (piece + 0.5) * width;
        const shade = (i + 3 * j + 7 * piece) % 8;
        s.box(
          shade === 0 ? p.hairCopper : shade === 1 ? p.hairChestnut : p.brick,
          [at, 0.764 + 0.352 * j, 0],
          [width - seam, 0.329, 0.861],
        );
      }
    }
    for (const k of sides) {
      const offset = k * 0.484;
      s.box(trim, [x, 2.184, offset], [0.528, 1.71, 0.095]);
      for (let j = -1; j < 2; j++) s.box(j ? p.khaki : p.mustardLight, [x, 2.15 + j * 0.382, k * 0.549], [0.17, 0.23, 0.093]);
    }
    if (i % 2 === 0) lantern(s, x, 4.29, 0);
  }
  return s;
}
