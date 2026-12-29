import { assetView } from '../../assets/viewTraits';
import { Quaternion, Vector3 } from 'three';
import { Sculpt, type Point } from '../props/Sculpt';

const brass = '#e69d4c',
  gold = '#ffd782',
  patina = '#24605c',
  bronze = '#3f3439',
  iron = '#123e40';
const up = new Vector3(0, 1, 0);
const diagonal = new Quaternion().setFromAxisAngle(up, Math.PI / 4);

// Follow the original foundry profiles. The square base and hood use
// half-widths, while the mouldings around the shaft are round.
function lantern(compact: boolean) {
  const s = new Sculpt(compact ? 8 : 12);
  const rim = (color: string, y: number, w: number, h: number) => s.box(color, [0, y, 0], [w, h, w]);
  const hood = (color: string, y: number, r: number, top: number, end: number) =>
    s.profile(
      color,
      [0, 0, 0],
      [
        [y, r * Math.SQRT2, r * Math.SQRT2],
        [top, end * Math.SQRT2, end * Math.SQRT2],
      ],
      4,
      diagonal,
      false,
    );
  hood(iron, 0.008, 0.308, 0.182, 0.297);
  rim(brass, 0.178, 0.593, 0.028);
  hood(patina, 0.221, 0.244, 0.462, 0.19);
  rim(brass, 0.475, 0.426, 0.038);
  s.profile(
    iron,
    [0, 0, 0],
    [
      [0.502, 0.183, 0.183],
      [0.939, 0.157, 0.157],
      [0.967, 0.179, 0.179],
    ],
    s.segments,
    undefined,
    false,
  );
  s.profile(
    patina,
    [0, 0, 0],
    [
      [1.136, 0.117, 0.117],
      [2.539, 0.096, 0.096],
    ],
    s.segments,
    undefined,
    false,
  );
  for (const [y, r] of [
    [0.984, 0.186],
    [1.13, 0.149],
    [2.55, 0.129],
  ])
    s.rod(brass, [0, y - 0.025, 0], [0, y + 0.025, 0], r, r, s.segments);
  rim(brass, 2.947, 0.453, 0.046);
  rim(brass, 3.492, 0.657, 0.032);
  hood(patina, 3.508, 0.321, 3.65, 0.163);
  rim(gold, 3.754, 0.238, 0.031);
  if (!compact) {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      const point = (d: number, h: number): Point => [d * Math.sin(a), h, d * Math.cos(a)];
      s.box(brass, point(0.171, 0.729), [0.021, 0.33, 0.018], 0, a);
      s.egg(gold, point(0.173, 0.74), [0.033, 0.069, 0.033], 6);
      s.rod(brass, point(0.192, 2.975), point(0.268, 3.436), 0.012, 0.013, 5);
      s.box(brass, point(0.24, 3.304), [0.526, 0.015, 0.023], 0, a);
      s.box(bronze, point(0.311, 0.093), [0.301, 0.116, 0.017], 0, a);
      s.egg(brass, point(0.325, 0.093), [0.041, 0.041, 0.041], 6);
    }
  }
  return s.geometry();
}

function hydrant(compact: boolean) {
  const s = new Sculpt(compact ? 10 : 16);
  const band = (c: string, y: number, r: number, h: number) => s.rod(c, [0, y - h * 0.5, 0], [0, y + h * 0.5, 0], r, r, s.segments);
  band(bronze, 0.055, 0.303, 0.054);
  // Some corner posts stand on the lower road slab beneath the pavement.
  // Continue the casting up to the barrel so the anchors meet both surfaces.
  s.profile(
    '#af3725',
    [0, 0, 0],
    [
      [0.068, 0.294, 0.294],
      [0.192, 0.283, 0.283],
      [0.214, 0.25, 0.25],
      [0.229, 0.19, 0.19],
    ],
  );
  band(bronze, 0.186, 0.293, 0.025);
  band(brass, 0.375, 0.204, 0.055);
  band(brass, 0.746, 0.264, 0.029);
  band(brass, 1.023, 0.076, 0.049);
  for (let i = 0; i < 2; i++) {
    const point = (d: number, h: number, w = 0): Point => (i === 0 ? [d, h, w] : [w, h, d]);
    s.rod(bronze, point(0.223, 0.57), point(0.272, 0.57), 0.122, 0.123, s.segments);
    s.rod(brass, point(0.29, 0.57), point(0.337, 0.57), 0.122, 0.109, s.segments);
    s.rod(iron, point(0.334, 0.57), point(0.38, 0.57), 0.045, 0.044, 6);
    if (compact) continue;
    for (const k of [-1, 1]) {
      s.rod(gold, point(k * 0.211, 0.806), point(k * 0.211, 0.853), 0.03, 0.028, 6);
      s.rod(brass, point(k * 0.224, 0.193), point(k * 0.224, 0.258), 0.04, 0.035, 6);
    }
    // The two cap chains hang on opposite sides of the elbow.
    let start = point(0.313, 0.49, -0.05);
    for (let j = 1; j <= 9; j++) {
      const t = j / 9;
      const end = point(0.313 - 0.187 * t, 0.49 + 0.235 * t - 0.236 * Math.sin(t * Math.PI), -0.05 - 0.146 * t);
      s.rod(j % 2 ? bronze : brass, start, end, 0.013, 0.014, 4);
      start = end;
    }
  }
  return s.geometry();
}

function crossingPost(compact: boolean) {
  const s = new Sculpt(compact ? 8 : 12);
  for (const y of [2.265, 2.65]) {
    s.box(iron, [-0.008, y, 0], [0.226, 0.369, 1.324], 0.027);
  }
  const band = (paint: string, bottom: number, top: number, r: number, end = r) =>
    s.rod(paint, [0, bottom, 0.33], [0, top, 0.33], r, end, s.segments);
  band(patina, 0.389, 2.087, 0.079, 0.073);
  band(bronze, 0.381, 0.611, 0.131, 0.085);
  band(brass, 0.429, 0.476, 0.138);
  band(brass, 0.568, 0.605, 0.103);
  band(brass, 1.934, 1.975, 0.095);
  band(iron, 1.975, 2.11, 0.096, 0.142);
  band(brass, 2.822, 2.887, 0.124, 0.079);
  s.egg(gold, [0, 2.928, 0.33], [0.075, 0.086, 0.075], compact ? 6 : 10);
  return s.geometry();
}

const fittings = { crossingPost, lantern, hydrant };

/** The trim rides the fixture's own LOD, streaming and occlusion. */
export function streetMetal(id: string, compact: boolean) {
  const trim = assetView(id)?.metalwork;
  return trim && fittings[trim](compact);
}

// The railings, lamp posts and litter basket are part of the café mesh.
// The existing basket has a solid lid. Seat an open hood over that lip.
function basketLid(s: Sculpt, compact: boolean) {
  const [x, z] = [0.75, -8.53];
  const ring = (ink: string, y: number, r: number, h: number, top = r) =>
    s.rod(ink, [x, y, z], [x, y + h, z], r, top, compact ? 12 : 18);
  ring(iron, 0.286, 0.296, 0.074, 0.278);
  ring(brass, 0.36, 0.282, 0.021);
  ring(patina, 1.083, 0.287, 0.111, 0.309);
  ring(brass, 1.185, 0.314, 0.023);
  ring(iron, 1.205, 0.307, 0.04, 0.299);
  ring('#281f2e', 1.244, 0.259, 0.009);
  for (const k of [-1, 1]) {
    s.box(iron, [x, 1.295, z + k * 0.245], [0.241, 0.142, 0.064], 0.013);
    s.rod(brass, [x + 0.119, 1.298, z + k * 0.245], [x + 0.133, 1.298, z + k * 0.245], 0.018, 0.018, 6);
  }
  ring(patina, 1.346, 0.307, 0.042, 0.299);
  ring(iron, 1.388, 0.298, 0.077, 0.145);
  ring(brass, 1.463, 0.16, 0.012, 0.147);
  if (!compact) {
    const badge = (d: number): Point => [x + d * 0.8, 0.82, z + d * 0.6];
    s.rod(brass, badge(0.237), badge(0.284), 0.12, 0.12, 14);
    s.rod(iron, badge(0.284), badge(0.293), 0.098, 0.098, 14);
    s.rod(gold, badge(0.292), badge(0.301), 0.052, 0.052, 10);
  }
}

// The pair at the café are cast into the building mesh itself to a
// smaller pattern, with a round foot and three hose connections.
export function cornerIronwork(compact: boolean) {
  const s = new Sculpt(compact ? 8 : 12);
  basketLid(s, compact);
  for (const side of [-1, 1]) {
    const z = 7.31 * side;
    const band = (y: number, r: number, h: number, c: string) => s.rod(c, [0, y - h * 0.5, z], [0, y + h * 0.5, z], r, r, s.segments);
    s.box(brass, [0, 0.502, z], [0.465, 0.042, 0.465]);
    s.box(iron, [0, 0.701, z], [0.307, 0.33, 0.307]);
    band(1.748, 0.073, 1.744, patina);
    for (const y of [0.882, 2.582, 2.943]) band(y, 0.114, 0.083, brass);
    band(2.94, 0.211, 0.044, iron);
    band(3.47, 0.181, 0.025, brass);
    if (!compact) {
      s.egg(gold, [0.158, 0.704, z], [0.032, 0.091, 0.064]);
      band(3.615, 0.042, 0.059, gold);
      for (const k of [-1, 1])
        for (const j of [-1, 1]) {
          s.rod(brass, [j * 0.137, 2.975, z + k * 0.137], [j * 0.101, 3.456, z + k * 0.101], 0.017, 0.016, 6);
        }
    }
  }
  const x = 0.69,
    z = -7.78;
  s.rod(bronze, [x, 0.275, z], [x, 0.332, z], 0.201, 0.201, s.segments);
  s.rod(brass, [x, 0.841, z], [x, 0.891, z], 0.156, 0.156, s.segments);
  s.rod('#fff2c7', [x, 0.492, z], [x, 0.545, z], 0.131, 0.131, s.segments);
  s.rod(brass, [x, 1.025, z], [x, 1.144, z], 0.069, 0.048, 6);
  for (const [u, v] of [
    [0, 1],
    [0, -1],
    [1, 0],
  ]) {
    const axis = (d: number): Point => [x + u * d, 0.716, z + v * d];
    const r = u ? 0.192 : 0.241;
    s.rod(iron, axis(r - 0.081), axis(r - 0.042), 0.099, 0.103, s.segments);
    s.rod(brass, axis(r - 0.045), axis(r + 0.006), 0.104, 0.091, s.segments);
    s.rod(bronze, axis(r + 0.004), axis(r + 0.044), 0.044, 0.042, 6);
  }
  return s;
}
