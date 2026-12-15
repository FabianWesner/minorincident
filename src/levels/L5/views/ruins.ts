import { l5Fires } from '../data';
import { lostProperty } from './lastOrders';
import type { Placement } from '../../../content/districts/types';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import type { DistrictView } from '../../../render/DistrictView';
import { Sculpt } from '../../../render/props/Sculpt';

const { khakiLight, brick, brass, leather, navySeam, silver, picketWhite, backpackTeal, denim, asphalt } = palette;
const rubble = [khakiLight, leather, brick, silver, brick, asphalt];
const textiles = [denim, backpackTeal, brick];
const tileSize = 32;
const squareTop = 0.058;

function support(district: DistrictView, x: number, z: number) {
  const minimum = x > -36 && x < 2 && z > -22 && z < 35 ? squareTop : 0;
  return Math.max(minimum, district.groundAt(x, z) ?? 0);
}

/** A sprung lid and two strapped bundles with the contents blowing east. */
function suitcase(s: Sculpt, rng: Rng, x: number, y: number, z: number, low: boolean) {
  const fabric = textiles[Math.floor(rng.next() * textiles.length)];
  const bevel = low ? 0 : 0.044;
  s.box(leather, [x, y + 0.136, z], [0.96, 0.28, 0.694], bevel);
  s.box(khakiLight, [x, y + 0.271, z], [0.856, 0.046, 0.592], bevel);
  s.box(fabric, [x, y + 0.109, z - 0.67], [0.957, 0.188, 0.635], bevel);
  s.box(navySeam, [x, y + 0.2, z - 0.658], [0.837, 0.034, 0.53], bevel);
  for (const k of [-1, 1]) {
    s.egg(k > 0 ? fabric : picketWhite, [x + k * 0.184, y + 0.304, z], [0.216, 0.121, 0.296], low ? 6 : 10);
    s.box(leather, [x + k * 0.167, y + 0.433, z], [0.062, 0.019, 0.54], bevel);
    s.box(brass, [x + k * 0.313, y + 0.203, z + 0.342], [0.115, 0.107, 0.041]);
    s.box(leather, [x + k * 0.12, y + 0.169, z + 0.39], [0.041, 0.051, 0.131]);
  }
  s.box(brass, [x, y + 0.167, z + 0.452], [0.283, 0.048, 0.045]);
  for (let i = 0; i < 8; i++) {
    const u = x + 0.44 + rng.next() * 1.89,
      v = z + 0.43 - rng.next() * 0.81,
      a = rng.next() * 2;
    const h = y + 0.007 + 0.003 * i;
    s.box(picketWhite, [u, h, v], [0.184, 0.006, 0.246], 0, a);
    s.box(i % 2 ? backpackTeal : brick, [u, h + 0.006, v], [0.142, 0.004, 0.036], 0, a);
  }
}

// Splinters spread from actual wall toes. Leave the rescue entrances clear.
function fragments(s: Sculpt, district: DistrictView, rng: Rng, p: Placement, low: boolean) {
  const { min, max } = p.visualAabb;
  const [x, , z] = p.position;
  const count = low ? 9 : 16;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const u = x + (max[0] - min[0]) * (rng.next() - 0.5);
    const v = z + side * ((max[2] - min[2]) * 0.5 + 0.29 + rng.next() ** 2 * 1.94);
    const y = support(district, u, v);
    const size = 0.117 + rng.next() * 0.293;
    const angle = rng.next() * 3;
    s.box(rubble[i % rubble.length], [u, y + 0.217 * size, v], [size, 0.473 * size, size * 0.674], 0, angle);
    if (i % 4 === 0) {
      s.box(leather, [u, y + 0.043, v], [size * 4.29, 0.073, 0.138], 0, angle + 0.19);
      s.box(khakiLight, [u, y + 0.057, v], [size * 2.88, 0.066, 0.094], 0, angle - 0.34);
    }
  }
}

function brokenGlass(s: Sculpt, district: DistrictView, rng: Rng, p: Placement) {
  const [x, , z] = p.position;
  const cos = Math.cos(p.yaw),
    sin = Math.sin(p.yaw);
  for (let i = 0; i < 17; i++) {
    const along = rng.next() * 3.6 - 1.6,
      across = (i % 2 ? 1 : -1) * (1.32 + rng.next() ** 2 * 1.76);
    const u = x + cos * along + sin * across,
      v = z + cos * across - sin * along;
    const h = support(district, u, v);
    const size = 0.097 + rng.next() * 0.181;
    // Flat triangular safety glass with alternating sky and street reflections.
    const glass = i % 3 ? silver : i % 2 ? navySeam : backpackTeal;
    s.rod(glass, [u, h + 0.004, v], [u, h + 0.023, v], size * 0.63, size * 0.51, 3);
    if (!i) {
      // A detached trim ring beside a small fan of glass.
      s.rod(asphalt, [u, h, v], [u, h + 0.093, v], 0.284, 0.227, 12);
      s.rod(silver, [u, h + 0.097, v], [u, h + 0.129, v], 0.189, 0.137, 10);
      s.rod(navySeam, [u, h + 0.12, v], [u, h + 0.147, v], 0.086, 0.081, 8);
    }
  }
}

/** Smouldering stands at the three existing fire centres. Keep fragments
 * low and inside the burn radius so the edge of the danger stays legible. */
function pyre(s: Sculpt, x: number, z: number, radius: number, low: boolean) {
  const beams = [leather, navySeam, asphalt, brick];
  const count = low ? 12 : 20;
  const goldenAngle = 2.4;
  for (let i = 0; i < count; i++) {
    const a = i * goldenAngle;
    const distance = radius * Math.sqrt(i / count) * 0.78;
    const u = x + Math.cos(a) * distance,
      v = z + Math.sin(a) * distance;
    const height = 0.064 + 0.23 * (1 - distance / radius);
    s.box(beams[i % beams.length], [u, squareTop + height / 2, v], [0.47, height, 0.304], 0, a);
  }
  for (const side of [-1, 1]) {
    s.rod(asphalt, [x - radius, squareTop + 0.122, z + side * 0.28], [x + 0.51, 0.49, z - side * 0.17], 0.136, 0.11, 4);
    s.box(denim, [x + 0.61, 0.172, z + side * 0.32], [0.16, 0.231, 0.81], 0, side * 0.79);
  }
}

export function salvage(district: DistrictView, low: boolean) {
  const tiles = new Map<string, Sculpt>();
  const tile = (x: number, z: number) => {
    const key = Math.floor(x / tileSize) + '/' + Math.floor(z / tileSize);
    if (!tiles.has(key)) tiles.set(key, new Sculpt());
    return tiles.get(key)!;
  };
  for (const p of district.world.districts[0].decay.placements) {
    if (!p.decay) continue;
    const [x, , z] = p.position;
    const rng = new Rng(184, p.id);
    if (p.decay === 'w5' || p.decay === 'w3') fragments(tile(x, z), district, rng, p, low);
    if (p.decay === 'wrecked' || p.decay === 'burned') brokenGlass(tile(x, z), district, rng, p);
  }
  for (const {
    at: [x, z],
    r,
  } of l5Fires) {
    if (x > -36 && x < 2 && z > -22 && z < 35) pyre(tile(x, z), x, z, r, low);
  }
  // The barricade was scavenged along the north arcade. Use the same
  // seeded fragments as the courtyards, keeping the open doors clear.
  for (const p of district.world.districts[0].layout.placements) {
    if (p.assetId !== 'bld.storefront-row' || p.position[2] > -50) continue;
    const [x, , z] = p.position;
    const s = tile(x, z);
    const scatter = new Rng(53, p.id);
    for (const side of [-1, 1]) {
      const centre = x + side * (3.4 + scatter.next() * 2.6);
      const verge = p.visualAabb.max[2] + 0.81;
      for (let i = 0; i < (low ? 14 : 23); i++) {
        const u = centre + (scatter.next() - 0.5) * 2.82;
        const v = verge + scatter.next() ** 2 * 1.57;
        const h = support(district, u, v);
        const size = 0.11 + 0.23 * scatter.next();
        s.box(rubble[i % rubble.length], [u, h + 0.24 * size, v], [size, size * 0.5, size * 0.68], 0, i);
      }
      const y = support(district, centre, verge);
      s.box(leather, [centre, y + 0.102, verge], [1.87, 0.158, 0.23], 0, side * 0.22);
      s.box(denim, [centre, y + 0.194, verge], [1.17, 0.04, 0.331], 0, -side * 0.32);
    }
  }
  const luggageX = -46.21,
    luggageZ = 48.26;
  lostProperty(tile(luggageX, luggageZ), luggageX, support(district, luggageX, luggageZ), luggageZ);
  const rng = new Rng(271, 'left luggage');
  for (const [x, z] of [
    [-77.4, -46.64],
    [-48.38, 47.17],
    [-9.65, 5.38],
    [35.03, -44.782],
  ]) {
    suitcase(tile(x, z), rng, x, support(district, x, z), z, low);
  }
  return tiles.values();
}
