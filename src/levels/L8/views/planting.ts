import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { palette as p } from '../../../data/palette';
import type { L8BossId } from '../data/bosses';

const jade = [p.tealLight, p.foliage, p.apronOlive, p.grass, p.foliageDark];
const sandstone = [p.khaki, p.khakiLight, p.sidewalk, p.khakiSeam];
const desert = [p.mustard, p.khakiLight, p.grass, p.apronSage];
const petal = [p.corgiPink, p.survivorRed, p.schoolBusYellow];
const plumage = 2.399963;

/** Folded fronds. Each one has a raised keel and a bent tip. */
export function rosette(s: Sculpt, x: number, y: number, z: number, r: number, dry = false, bloom = false) {
  const count = s.segments < 7 ? 7 : 10;
  for (let i = 0; i < count; i++) {
    const a = plumage * i + x,
      c = Math.cos(a),
      d = Math.sin(a),
      reach = r * (1 - (0.59 * i) / count);
    const top = r * (0.47 + (0.84 * i) / count);
    const rows: Point[][] = [];
    for (const [t, h, f] of [
      [0, 0, 0.03],
      [0.36, 0.74, 0.1],
      [0.81, 1, 0.132],
      [1, 0.75, 0.004],
    ]) {
      const w = f * r * (dry ? 0.37 : 1);
      rows.push([-1, 0, 1].map(k => [x + c * t * reach - d * w * k, y + h * top - w * 0.51 * Math.abs(k), z + d * t * reach + c * w * k]));
    }
    const swatches = dry ? desert : jade;
    const ink = swatches[i % swatches.length];
    s.sheet(ink, rows, [0.51, 0.99, 1.22, 0.93]);
    s.sheet(
      ink,
      rows.map(row => row.reverse()),
      [0.44, 0.68, 0.86, 0.61],
    );
  }
  if (!bloom) return;
  for (let j = 0; j < 3; j++) {
    const tip: Point = [x + 0.31 * r * Math.cos(j * 2), y + r * (1.16 + j * 0.164), z + 0.34 * r * Math.sin(j * 2)];
    s.rod(p.foliageDark, [x, y, z], tip, 0.027, 0.014, 4);
    s.egg(petal[(j + 1) % 3], tip, [0.087 * r, 0.181 * r, 0.087 * r], 5);
    tip[1] += 0.124 * r;
    s.egg(p.mustardLight, tip, [0.054 * r, 0.087 * r, 0.054 * r], 5);
  }
}

/** Rounded strata with non-concentric layers. Large rocks stay outside
 * the fight lane or around a solid that already blocks the player. */
export function rock(s: Sculpt, x: number, z: number, r: number, h: number, tone: string, base = 0.055) {
  const d = 0.65 * r;
  const sway = 0.167 * r * Math.cos(4 * x);
  s.profile(
    tone,
    [x, base, z],
    [
      [-0.02, 0.92 * r, 0.914 * d],
      [0.17 * h, 1.05 * r, d],
      [0.71 * h, 0.927 * r, 0.889 * d, sway],
      [0.95 * h, 0.73 * r, 0.754 * d, sway, 0.106 * r],
      [h, 0.631 * r, 0.48 * d, -0.16 * r, 0.17 * r],
    ],
    r < 0.6 ? 6 : s.segments + 1,
  );
}

function thorn(s: Sculpt, x: number, z: number, y: number, r: number) {
  const fork: Point = [x - 0.42 * r, y + 2.35 * r, z + 0.226 * r];
  s.rod(p.hairShadow, [x, y, z], fork, 0.32 * r, 0.159 * r);
  for (let i = 0; i < 5; i++) {
    const a = i * plumage;
    const end: Point = [fork[0] + Math.cos(a) * 1.473 * r, y + (3.46 + 0.643 * Math.cos(i)) * r, z + Math.sin(a) * r * 1.382];
    const bend: Point = [end[0], end[1] - 0.706 * r, end[2]];
    s.rod(p.hairChestnut, fork, bend, 0.134 * r, 0.096 * r, 6);
    s.rod(p.hairBrown, bend, end, 0.11 * r, 0.069 * r, 6);
    // Broad, shingled sprays with a high centre and drooping tips.
    const count = s.segments < 7 ? 14 : 23;
    for (let n = 0; n < count; n++) {
      const angle = n * plumage + a;
      const c = Math.cos(angle),
        d = Math.sin(angle);
      const length = r * (0.62 + 0.87 * Math.sqrt(n / count));
      const height = end[1] + r * (0.46 - (0.75 * n) / count);
      const rows: Point[][] = [];
      for (const [t, width, rise] of [
        [0, 0.08, 0],
        [0.43, 0.37, 0.24],
        [0.8, 0.32, 0.16],
        [1, 0.035, -0.07],
      ]) {
        const u = end[0] + t * length * c,
          v = end[2] + t * length * d;
        const h = height + rise * r;
        rows.push([
          [u - d * width * r, h, v + c * width * r],
          [u, h + width * r * 0.36, v],
          [u + d * width * r, h, v - c * width * r],
        ]);
      }
      const ink = n > count * 0.7 ? p.foliageDark : n % 3 ? p.foliage : p.grass;
      s.sheet(ink, rows, [0.58, 0.94, 1.18, 1.07]);
      s.sheet(
        ink,
        rows.map(row => row.reverse()),
        [0.42, 0.64, 0.75, 0.63],
      );
    }
  }
}

function ledge(s: Sculpt, x: number, z: number, dry: boolean, h: number) {
  const tint = dry ? [p.hairCopper, p.woodWarm, p.khaki] : [p.trouserSeam, p.hairSilver, p.apronSage];
  for (let j = -1; j < 2; j++) {
    const u = x + j * 1.476;
    rock(s, u, z, 1.489, h * (1 - 0.217 * Math.abs(j)), tint[j + 1]);
    rock(s, u + 0.61, z + 0.857, 0.796, h * 0.396, tint[1]);
    rosette(s, u - 0.157, 0.12, z + 1.267, 0.571 + 0.104 * j, dry, j === 0);
    if (j === 0) rosette(s, u, h, z, 0.987, dry, !dry);
  }
}

// The three island groups use the same local centres and yaw as their
// solid cover. The broken skirts stay below ankle height outside the rock.
function islands(s: Sculpt, id: L8BossId) {
  const pool = id === 'flamingo';
  const sites =
    id === 'lion'
      ? [
          [-4, 2, 0],
          [5, -4, Math.PI / 3],
          [-6, -8, (2 * Math.PI) / 3],
        ]
      : pool
        ? [
            [-6, 4, Math.PI / 2],
            [6, 4, Math.PI / 2],
            [0, -6, 0],
          ]
        : id === 'zebra'
          ? [
              [-8, -4, Math.PI / 2],
              [8, -4, Math.PI / 2],
              [0, 7, 0],
            ]
          : [];
  for (const [x, z, yaw] of sites) {
    const c = Math.cos(yaw),
      d = Math.sin(yaw);
    const long = id === 'lion' ? 1.5 : 1.034;
    for (let i = 0; i < 16; i++) {
      const a = i * plumage,
        along = long * Math.sin(a),
        across = 0.487 * Math.cos(a);
      const u = x + c * along + d * across,
        v = z - d * along + c * across;
      const r = 0.355 + 0.119 * Math.cos(i * 3);
      rock(s, u, v, r, r * (1.424 + 0.66 * Math.sin(i)), pool ? jade[i % 3] : sandstone[i % sandstone.length], 0.112);
      if (i % 3 === 0) rosette(s, u, 0.203, v, 0.447 + 0.27 * Math.sin(i + z), !pool, i % 2 === 0);
    }
    for (let i = 0; i < 23; i++) {
      const a = i * plumage,
        along = 1.872 * long * Math.sin(a),
        across = 1.527 * Math.cos(a);
      const u = x + c * along + d * across,
        v = z - d * along + c * across;
      const r = 0.093 + 0.062 * Math.cos(i);
      s.egg(pool ? p.apronSage : p.khakiLight, [u, 0.167, v], [1.61 * r, 0.54 * r, r], 4);
    }
    if (pool) {
      for (let i = 0; i < 9; i++) {
        const tip: Point = [x + 0.217 * Math.sin(i), 1.53 + 0.47 * Math.cos(i * 3.62), z + 0.797 * Math.cos(i)];
        s.rod(p.grass, [tip[0], 0.15, tip[2]], tip, 0.024, 0.016, 4);
        s.egg(i % 3 ? p.hairCopper : p.mustard, tip, [0.059, 0.234, 0.059], 5);
      }
    }
  }
}

function forage(s: Sculpt, dry: boolean) {
  for (let i = 0; i < 49; i++) {
    const a = plumage * i,
      radius = 7.21 + 5.183 * Math.abs(Math.cos(i * 0.615));
    const x = Math.cos(a) * radius,
      z = Math.sin(a) * radius;
    const r = 0.182 + 0.147 * Math.sin(a * 4);
    if (i % 4 === 0) rosette(s, x, 0.139, z, r, dry, !dry);
    for (let j = 0; j < 10; j++) {
      const t = j * plumage,
        u = x + 0.643 * Math.cos(t),
        v = z + 0.426 * Math.sin(t);
      const h = (0.024 + j * 0.027) * (0.864 + 0.486 * Math.sin(i));
      s.rod(dry ? desert[j % 4] : jade[j % 5], [u, 0.135, v], [u + h * 0.45, 0.156 + h, v + 0.125 * Math.cos(i + j)], 0.034, 0.002, 3);
    }
  }
}

// A keeper's cargo net between the stone door returns. The belly of the net
// clears the walkable passage. It uses no supports on destructible objects.
function canopy(s: Sculpt) {
  const post = p.hairChestnut,
    tie = p.khakiLight;
  for (const z of [-8, -4]) {
    s.box(p.backpackTealDark, [0, 1.96, z], [0.735, 0.164, 2.214]);
    for (const k of [-1, 1]) {
      s.rod(post, [0, 1.84, z + k * 0.84], [0, 2.575, z + k * 0.84], 0.083, 0.076, 7);
      s.box(p.woodWarm, [k * 0.306, 0.973, z], [0.092, 1.033, 1.514]);
      for (let j = 0; j < 4; j++) s.box(j % 2 ? p.mustard : p.khaki, [k * 0.372, 1.425 - j * 0.176, z], [0.046, 0.056, 1.164 - j * 0.247]);
    }
    for (let i = 0; i < 5; i++) rosette(s, 0, 2.045, z + i * 0.33 - 0.66, 0.421 + 0.21 * Math.cos(i), false, i % 2 === 0);
    for (let i = 0; i < 3; i++) rosette(s, 0.305, 0.114, z + i * 0.632 - 0.53, 0.411, false, true);
  }
  for (const z of [-7.16, -4.84]) {
    s.rod(post, [0, 2.386, z], [0, 4.427, z], 0.086, 0.072, 6);
    s.rod(tie, [0, 4.318, z], [0, 4.459, z], 0.112, 0.109, 7);
  }
  // Splice around the beam above the two gateposts.
  for (const k of [-1, 1]) {
    let previous: Point = [0, 4.328, -7.16];
    for (let j = 1; j <= 16; j++) {
      const t = j / 16,
        belly = Math.sin(t * Math.PI);
      const at: Point = [k * 0.414 * belly, 4.328 - 0.636 * belly, -7.16 + t * 2.32];
      s.rod(tie, previous, at, 0.033, 0.033, 5);
      if (j % 2 === 1) s.rod(p.woodWarm, [0, at[1], at[2]], at, 0.056, 0.059, 6);
      previous = at;
    }
  }
}

function forestFloor(s: Sculpt) {
  // Broken bases stay low when the gorilla shatters the dead trunks.
  for (const x of [-5, 5])
    for (const z of [-6, 4]) {
      for (let i = 0; i < 9; i++) {
        const a = i * plumage,
          c = Math.cos(a),
          d = Math.sin(a);
        const radius = 0.303 + 0.157 * Math.sin(i);
        rock(s, x + c * 0.544, z + d * 0.579, radius, 0.293, p.apronSage);
        if (i % 2 === 1) rosette(s, x + c * 0.839, 0.143, z + d * 0.787, radius * 1.194, false, i === 3);
        s.rod(p.hairChestnut, [x + 0.1 * c, 0.238, z + 0.1 * d], [x + c * 1.413, 0.141, z + d * 1.134], 0.114, 0.012, 5);
      }
    }
}

/** The double fences leave room for landscape outside the playable pen. */
export function banks(id: L8BossId, low: boolean) {
  const s = new Sculpt(low ? 6 : 9);
  const dry = id === 'zebra' || id === 'lion' || id === 'elephant';
  for (let i = 0; i < 32; i++) {
    const side = i % 4,
      u = -11.76 + 3.36 * Math.floor(i / 4);
    if (Math.abs(u) < 4) continue;
    const x = side < 2 ? u : side === 2 ? -13.54 : 13.54,
      z = side > 1 ? u : side === 0 ? -13.54 : 13.54;
    if (id === 'elephant' && x < -11 && z < 0) continue;
    rock(s, x, z, 0.714 + 0.387 * Math.sin(i), 0.452 + 0.304 * Math.sin(i * 4), dry ? p.khaki : p.apronSage);
    rosette(s, x + 0.277, 0.15, z + 0.37, 0.557 + 0.217 * Math.cos(i), dry, i % 4 === 0);
  }
  islands(s, id);
  if (id !== 'flamingo') forage(s, dry);
  if (id === 'elephant') {
    thorn(s, 13.65, -5.64, 0.15, 0.96);
    ledge(s, -14.038, 5.033, true, 2.553);
    return [s];
  }
  if (id === 'flamingo') {
    ledge(s, 4, -12.734, false, 2.411);
    ledge(s, -7.428, -12.446, false, 3.126);
    for (let i = 0; i < 17; i++) {
      const a = i * plumage;
      const x = Math.cos(a) * 9.826,
        z = Math.sin(a) * 8.849;
      rock(s, x, z, 0.34 + 0.209 * Math.sin(i), 0.283, p.apronSage, 0.07);
      if (i % 3 === 0) rosette(s, x, 0.218, z, 0.532, false, true);
    }
    return [s];
  }
  if (id === 'monkey') {
    canopy(s);
    ledge(s, 7.357, -12.885, false, 2.316);
    return [s];
  }
  if (id === 'gorilla') {
    forestFloor(s);
    ledge(s, -14.971, -4.731, false, 4.648);
    ledge(s, 9.669, -14.759, false, 3.386);
    return [s];
  }
  // The two broad savanna backdrops can be culled separately from the playable islands.
  const backdrop = new Sculpt(s.segments);
  ledge(backdrop, -11.01, -15.521, true, id === 'lion' ? 4.723 : 2.331);
  // The service path across the north bank of the zebra pen runs through the eastern outcrop.
  ledge(backdrop, 8.63, -15.479, true, id === 'zebra' ? 0.58 : 3.127);
  thorn(backdrop, -8.493, -14.1, 0.241, 0.94);
  thorn(backdrop, 14.3, 8.32, 0.133, 0.91);
  if (id === 'lion') {
    ledge(backdrop, -15.815, 2.479, true, 3.914);
    ledge(backdrop, -15.614, 9.338, true, 2.292);
  }
  return [s, backdrop];
}
