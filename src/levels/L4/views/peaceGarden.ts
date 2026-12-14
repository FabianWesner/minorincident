import { palette } from '../../../data/palette';
import type { BedLayout } from '../../../render/district/StreetPlanting';
import { Sculpt } from '../../../render/props/Sculpt';
import { box } from '../../../render/district/signCanvas';

export const memorial = { x: -42.86, z: -14.96, plateY: 1.18, depth: 0.291 };
const { khakiLight, khakiSeam, brass, canvasTan, tealDark, schoolBusYellow, navySeam, picketWhite } = palette;
const ends = [-1, 1];

// The green courts on three sides of the square are walkable. Hold the
// taller plants against foundations and leave clear breaks at the doors.
export const peaceGarden: BedLayout = (plant, shrub, compact, random, pine) => {
  const flowers = (x: number, z: number, dx: number, dz: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const t = random();
      const f = (random() - 0.5) * 0.81;
      plant(x + t * dx + (dz ? f : 0), z + t * dz + (dx ? f : 0), 0.78 + 0.51 * random(), i % 4 !== 0);
    }
  };
  const borderCount = compact ? 18 : 32;
  for (const z of [-20.72, -19.05, -17.62, -12.24, -10.65, -9.17]) {
    pine(-42.58, 0, z, z, 0.81 + random() * 0.42);
    shrub(-42.17, 0.251, z + 0.328, z, 1.04);
  }
  for (const x of [-41.32, -39.55, -37.42]) {
    pine(x, 0, -8.22, x, 0.713 + random() * 0.43);
    shrub(x + 0.23, 0.22, -8.63, x, 1.1);
  }
  flowers(-41.94, -21.96, 0, 13.2, borderCount * 2);
  flowers(-42.12, -9.01, 5.43, 0, borderCount);
  flowers(-37.69, -20.56, 0, 11.67, borderCount);
  flowers(-42.1, 3.18, 5.48, 0, borderCount);
  for (const x of [-18.02, -15.58, -10.99, -7.41, -5.17, -2.61, 0.62]) {
    pine(x, 0, -23.76, x, 0.777 + random() * 0.34);
    shrub(x + 0.39, 0.151, -23.49, x, 0.84);
  }
  flowers(-18.13, -22.79, 18.9, 0, borderCount * 2);
  flowers(-42.54, 16.98, 5.48, 0, borderCount);
  // Margins of the two southern walks and the steps at Harbor Street.
  flowers(-51.05, 19.1, 0, 13.5, borderCount);
  flowers(-42.61, 33.11, 4.52, 0, borderCount);
  flowers(69.7, -9.93, 0, 4.2, borderCount);
  flowers(69.7, -2.82, 0, 4.8, borderCount);
  for (const side of ends) {
    for (let i = 0; i < 4; i++) shrub(memorial.x + 0.254, 0.31, memorial.z + side * (1.09 + i * 0.357), i, 0.852);
  }
};

/** Bronze wheel set in the retaining wall of the old sailors' garden. */
export function seafarers(compact: boolean) {
  const s = new Sculpt(compact ? 8 : 12);
  for (const k of ends) {
    s.box(khakiLight, [1.496 * k, 0.684, 0], [1.35, 1.322, 0.29]);
    s.box(canvasTan, [1.51 * k, 1.376, 0.019], [1.438, 0.176, 0.389]);
    for (const x of [0.921, 2.1]) {
      s.box(khakiSeam, [k * x, 0.827, 0.048], [0.213, 1.633, 0.239]);
      s.box(canvasTan, [k * x, 1.64, 0.056], [0.262, 0.12, 0.32]);
    }
    s.profile(
      brass,
      [0.921 * k, 1.698, 0.055],
      [
        [0, 0.1, 0.1],
        [0.11, 0.124, 0.124],
        [0.21, 0.04, 0.04],
      ],
    );
  }
  s.box(canvasTan, [0, 1.623, 0], [1.792, 3.21, 0.348]);
  s.box(khakiSeam, [0, 3.183, 0.029], [1.9, 0.127, 0.398]);
  s.box(canvasTan, [0, 3.287, 0.025], [2.057, 0.115, 0.459]);
  s.box(navySeam, [0, 0.367, 0.043], [1.862, 0.637, 0.386]);
  s.box(tealDark, [0, 1.969, 0.162], [1.56, 2.36, 0.083]);
  s.box(brass, [0, memorial.plateY, 0.234], [1.441, 0.621, 0.097]);
  const hub = 2.329;
  const point = (i: number, r: number): [number, number, number] => [
    Math.cos((i * Math.PI) / 12) * r,
    hub + Math.sin((i * Math.PI) / 12) * r,
    0.251,
  ];
  for (let i = 0; i < 24; i++) {
    s.rod(brass, point(i, 0.502), point(i + 1, 0.502), 0.048, 0.048, 5);
    if (i % 3 === 0) {
      s.rod(brass, point(i, 0.052), point(i, 0.635), 0.048, 0.035, 6);
      s.egg(schoolBusYellow, point(i, 0.651), [0.055, 0.055, 0.061], 6);
    }
  }
  s.egg(brass, [0, hub, 0.257], [0.18, 0.18, 0.09]);
  s.egg(picketWhite, [0, hub, 0.321], [0.082, 0.082, 0.043]);
  return s;
}

export function plaque(c: CanvasRenderingContext2D) {
  box(c, 0, 0, 504, 188, tealDark);
  c.fillStyle = canvasTan;
  c.font = '900 51px Arial';
  c.fillText('LOST AT SEA', 252, 57);
  box(c, 37, 93, 430, 5, brass);
  c.font = 'bold 31px Arial';
  c.fillText('FAIRHAVEN HARBOR', 252, 141);
}
