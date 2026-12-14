import { palette } from '../../../data/palette';
import { box, disc, paint } from '../../../render/district/signCanvas';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { l4Wall } from '../perimeter';

const { navy, navySeam, schoolBusYellow, picketWhite, asphalt, sidewalk, hairWhite, khakiSeam } = palette;
const ends = [-1, 1];
const halfDepth = l4Wall.depth / 2;
export const shoulder = 0.8;
export const panelHeight = 0.48;
export const panelWidth = 1.48;
export const panelY = 1.18;

/** One running metre. The instance supplies the slot length. */
export function casting() {
  const s = new Sculpt();
  s.box(asphalt, [0, 0.068, 0], [0.985, 0.128, l4Wall.depth]);
  s.box(sidewalk, [0, 0.164, 0], [1, 0.105, l4Wall.depth - 0.014]);
  s.box(hairWhite, [0, 0.526, 0], [0.99, 0.53, 0.178]);
  s.box(navySeam, [0, shoulder - 0.027, 0], [1, 0.054, 0.201]);
  for (const sign of ends) {
    // Chamfer the footing with a darker return at either end.
    const corners = (x: number): Point[] => [
      [x, 0.214, -halfDepth + 0.007],
      [x, 0.214, halfDepth - 0.007],
      [x, 0.393, 0.089],
      [x, 0.393, -0.089],
    ];
    const [a, b, c, d] = corners(0.5 * sign);
    const face = sign > 0 ? [b, a, c, d] : [a, b, d, c];
    s.sheet(sidewalk, [face.slice(0, 2), face.slice(2)], [0.82, 1]);
    const edge = (y: number, z: number): Point[] => [
      [-sign * 0.5, y, z * sign],
      [sign * 0.5, y, z * sign],
    ];
    s.sheet(picketWhite, [edge(0.214, halfDepth - 0.007), edge(0.393, 0.089)], [0.78, 1]);
    s.sheet(navy, [edge(0.535, 0.091), edge(0.736, 0.091)], [0.9, 1]);
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.132;
      const stripe = (y: number, u: number): Point[] => [
        [(x + u) * sign, y, 0.093 * sign],
        [(x + u + 0.062) * sign, y, 0.093 * sign],
      ];
      s.sheet(schoolBusYellow, [stripe(0.54, -0.055), stripe(0.731, 0.009)], [0.82, 1]);
    }
    for (const x of [-0.38, 0.38]) {
      s.box(navy, [x, 0.077, 0.201 * sign], [0.083, 0.095, 0.006]);
      s.box(khakiSeam, [x, 0.465, 0.092 * sign], [0.027, 0.058, 0.009]);
    }
  }
  return s.geometry();
}

/** One continuous curled wire over the coping. It slumps with the original stage. */
export function coils() {
  const s = new Sculpt();
  for (const x of [-0.26, 0.26]) {
    s.box(navy, [x, 0.151, 0], [0.025, 0.325, 0.047]);
    s.box(schoolBusYellow, [x, 0.287, 0], [0.028, 0.051, 0.056]);
  }
  const pitch = 9,
    samples = pitch * 6;
  const edge = (i: number, dy: number): Point => {
    const f = i / samples,
      a = f * pitch * 2 * Math.PI;
    return [f - 0.5, 0.185 + 0.123 * Math.cos(a) - 0.054 * Math.sin(Math.PI * f) + dy, 0.119 * Math.sin(a)];
  };
  const lower: Point[] = [],
    upper: Point[] = [];
  for (let i = 0; i <= samples; i++) {
    lower.push(edge(i, -0.012));
    upper.push(edge(i, 0.012));
  }
  s.sheet(asphalt, [lower, upper], [0.67, 1]);
  s.box(navySeam, [0, 0.201, 0], [1, 0.023, 0.023]);
  return s.geometry();
}

export function warningBoard() {
  return paint(512, 166, c => {
    box(c, 0, 0, 512, 166, navy);
    box(c, 5, 5, 502, 156, schoolBusYellow, 9);
    box(c, 11, 11, 490, 144, navy, 6);
    c.fillStyle = picketWhite;
    c.font = '900 48px sans-serif';
    c.fillText('MILITARY ZONE', 256, 55);
    box(c, 12, 94, 488, 61, schoolBusYellow);
    c.fillStyle = navy;
    c.font = 'bold 40px sans-serif';
    c.fillText('STAY INSIDE', 256, 126);
    for (const x of [24, 488]) for (const y of [26, 139]) disc(c, x, y, 5, asphalt);
  });
}
