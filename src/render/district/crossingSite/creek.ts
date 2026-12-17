import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import type { Placement } from '../../../content/districts/types';
import { Rng } from '../../../core/Rng';
import { Sculpt, type Point } from '../../props/Sculpt';
import { crossingCrash } from '../../../content/districts/crossingCrash';
import { assetView } from '../../../assets/viewTraits';

// Dimensions of the terrain cut (the shared crash-site gully, tools/blender/sslib/crossing_crash.py).
const rim = crossingCrash.gully.half,
  bed = 4,
  cut = crossingCrash.gully.depth,
  halfLength = 90,
  taper = 50;
export const channelX = crossingCrash.gully.x;
const waterLevel = -4.54;
export function channel() {
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const extent = 5,
    repeat = 40;
  for (let z = -halfLength; z <= halfLength; z++) {
    const y = (waterLevel * depth(z)) / cut + 0.009;
    const i = pos.length / 3;
    pos.push(channelX - extent, y, z, channelX + extent, y, z);
    uv.push(0, -z / repeat, 1, -z / repeat);
    if (i > 0) indices.push(i - 2, i, i - 1, i - 1, i, i + 1);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
const stone = ['#636878', '#827983', '#676071', '#999288', '#5f5a66'];
const moss = ['#9aab52', '#d3ac51', '#629362', '#778550'];

function depth(z: number) {
  const t = Math.min(1, (halfLength - Math.abs(z)) / taper);
  return cut * t * t * (3 - 2 * t);
}

// Leave the foundation exposed beneath the girders. Opposite banks
// meet the same waterline and follow the five metre terrain stations.
function ledges(s: Sculpt, side: number, rng: Rng) {
  const courses = [0, 0.064, 0.148, 0.237, 0.29, 0.45, 0.51, 0.68, 0.75, 1];
  const rows: Point[][] = courses.map(() => []);
  for (let i = -halfLength; i <= halfLength; i++) {
    const z = -side * i;
    const d = depth(z);
    for (const [j, l] of courses.entries()) {
      const inner = l > 0 && l < 1;
      const seam = inner ? l + 0.025 * Math.sin(z * 0.76 + j * 0.4) + 0.036 * (rng.next() - 0.5) : l;
      const protrusion = inner ? 0.14 + 0.24 * Math.cos(z * 0.96 + j) + rng.next() * 0.51 : 0;
      const x = rim - (rim - bed) * seam - (protrusion * d) / cut;
      rows[j].push([side * x, 0.016 - d * seam, z]);
    }
  }
  s.sheet('#7a6b63', rows, [1.01, 1.14, 0.42, 1.04, 0.46, 0.88, 0.36, 0.95, 0.32, 0.61]);
}
function boulder(s: Sculpt, rng: Rng, at: Point, r: number) {
  const shift = r * (rng.next() - 0.5) * 0.49;
  s.profile(stone[Math.floor(rng.next() * stone.length)], at, [
    [-r * 1.14, 0.76 * r, r],
    [0, r, 1.23 * r],
    [0.47 * r, 0.79 * r, 0.97 * r, shift],
    [0.64 * r, 0.43 * r, 0.63 * r, shift, 0.1 * r],
  ]);
}
function sedge(s: Sculpt, rng: Rng, [x, y, z]: Point, low: boolean) {
  const count = low ? 5 : 9;
  for (let i = 0; i < count; i++) {
    const t = i * 2.4,
      dx = Math.sin(t),
      dz = Math.cos(t);
    const reach = 0.17 + 0.3 * rng.next(),
      h = 0.31 + rng.next() * 0.6;
    const base: Point = [x + dx * 0.13, y - 0.093, z + dz * 0.13];
    const end: Point = [x + reach * dx, y + h, z + reach * dz];
    // A ribbon turns over at the shoulder. Keep the seed-bearing stem upright.
    const pair = (p: Point, w: number): Point[] => [
      [p[0] - dz * w, p[1], p[2] + dx * w],
      [p[0] + dz * w, p[1], p[2] - dx * w],
    ];
    const tip: Point = i === 2 ? end : [end[0] + dx * 0.32, end[1] - h * 0.21, end[2] + dz * 0.32];
    const rows = [
      pair(base, 0.051),
      pair([x + dx * reach * 0.73, y + h * 0.82, z + dz * reach * 0.73], 0.105),
      pair(tip, i === 2 ? 0.028 : 0.009),
    ];
    const tone = moss[i % moss.length];
    s.sheet(tone, rows, [0.35, 1.49, 1.18]);
    s.sheet(
      tone,
      rows.map(row => row.reverse()),
      [0.29, 1.12, 0.84],
    );
    if (i === 2) s.rod('#d58f42', end, [end[0] + dx * 0.054, end[1] + 0.235, end[2] + dz * 0.054], 0.048, 0.038, 5);
  }
}

/** Low broken ledges and meadow plants define the water's edge from the crash shot. */
export function riverbanks(low: boolean, placements: readonly Placement[]) {
  // Cull the two reaches on either side of the bridge independently.
  // Keep the continuous cliff faces together so their seams share normals.
  const segments = low ? 6 : 8;
  const cliffs = new Sculpt(segments);
  const patches = Array.from({ length: 4 }, () => new Sculpt(segments));
  const patch = (x: number, z: number) => patches[(x < 0 ? 0 : 2) + (z < 0 ? 0 : 1)];
  for (const side of [-1, 1]) {
    ledges(cliffs, side, new Rng(855 + side, 'strata'));
    const rng = new Rng(49 + side, 'outcrops');
    const growth = new Rng(108 + side, 'reed beds');
    for (let i = -66; i <= 66; i++) {
      if (Math.abs(i) < 8) continue;
      const z = i + rng.next(),
        d = depth(z);
      const s = patch(side, z);
      const shelf = 0.043 + rng.next() * 0.614;
      const x = rim - shelf * (rim - bed);
      const h = -shelf * d;
      const r = 0.61 + rng.next() ** 2 * 1.15;
      boulder(s, rng, [side * x, h, z], r);
      if (i % 2 === 0) {
        const reach = bed + 0.83 + rng.next() * 0.32;
        boulder(s, rng, [side * reach, -d * 0.717, z + 0.51], 0.49 + rng.next() * 0.72);
      }
      if (Math.abs(z) < 42) {
        if (i % 2 === 0) {
          boulder(s, rng, [side * (bed - 0.18), waterLevel - 0.113, z], 0.41 + rng.next() * 0.46);
          sedge(s, growth, [side * (bed - 0.16), waterLevel, z + 0.54], low);
        }
        sedge(s, growth, [side * (rim + 0.08 + growth.next() * 0.72), 0, z], low);
        if (i % 4 === 0) boulder(s, rng, [side * (rim + 0.473), -0.18, z + 0.63], 0.53);
      }
    }
  }
  // Trees rooted at grade as the channel shallows stand on small rock islands.
  const rock = new Rng(127, 'islets');
  for (const {
    position: [x, , z],
    assetId,
  } of placements) {
    if (!assetView(assetId)?.bankIslet || Math.abs(x - channelX) > rim || Math.abs(z) >= halfLength) continue;
    const d = depth(z),
      u = x - channelX,
      k = Math.sign(u);
    // Where the water narrows, tie the rooted trees back into the slope.
    const s = patch(u, z);
    const inset = k * (rim - Math.abs(u)) * 0.52;
    s.profile(
      '#827467',
      [u, 0, z],
      [
        [-d - 0.28, Math.abs(inset) + 2.6, 4.96, inset],
        [-d * 0.52, Math.abs(inset) + 2.03, 4.19, inset],
        [-0.28, Math.abs(inset) + 1.11, 2.52, inset],
        [0.036, Math.abs(inset) + 0.76, 1.31, inset],
      ],
    );
    for (let i = 0; i < 11; i++) {
      const v = z + rock.next() * 4 - 2;
      const t = rock.next();
      boulder(s, rock, [u - k * (1.12 + t), -t * d - 0.42, v], 0.69 + rock.next() * 0.72);
      if (i % 2 === 1) sedge(s, rock, [u - k * rock.next() * 0.73, 0, z + rock.next() - 0.5], low);
    }
  }
  return [cliffs, ...patches];
}

export function reflections(c: CanvasRenderingContext2D) {
  const r = new Rng(93, 'glints');
  const w = 512,
    h = 2048;
  c.scale(c.canvas.width / w, c.canvas.height / h);
  const channel = c.createLinearGradient(0, 0, w, 0);
  for (const [t, hue] of [
    [0, '#1b2b35'],
    [0.14, '#296471'],
    [0.34, '#387e92'],
    [0.59, '#235484'],
    [0.83, '#338297'],
    [1, '#213d54'],
  ] as const)
    channel.addColorStop(t, hue);
  c.fillStyle = channel;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 1760; i++) {
    const x = r.next() * w,
      z = r.next() * h;
    const distance = Math.abs(x - w / 2);
    c.fillStyle = i % 3 === 0 ? '#84bfc91e' : i % 3 === 1 ? '#121e424d' : '#83d8df49';
    c.beginPath();
    c.ellipse(x, z, 1.5 + r.next() * 4, 7 + r.next() ** 3 * 37, 0.28 * Math.sin(z * 0.04 + x), 0, Math.PI * 2);
    c.fill();
    if (distance > 180 || (x > 265 && x < 330 && i % 4 === 0)) {
      c.fillStyle = i % 2 ? '#bcedf09e' : '#f5cb9244';
      c.fillRect(x, z, r.next() * 13 + 2, 1.8);
    }
  }
  for (const x of [98, 387, 149, 344])
    for (const z of [119, 740, 1332, 1865]) {
      for (const size of [14, 25, 36]) {
        c.lineWidth = 1.6;
        c.strokeStyle = '#c8ecee98';
        c.beginPath();
        c.ellipse(x, z, size * 0.88, size, 0, r.next(), 2.4 + r.next());
        c.stroke();
      }
    }
}
