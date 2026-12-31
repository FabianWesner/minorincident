import { l2 } from '../data';
import { palette } from '../../../data/palette';
import type { Sculpt } from '../../../render/props/Sculpt';

const { brass, brick, canvasTan, redDark, tealDark, tealLight, navy, schoolBusYellow, picketWhite } = palette;

// One frame for the windows, displays, entrance lights and fascia on
// each wall. Depth is measured out from the fixed glass centre line.
export const marketFronts = [
  { x: -51.35 + l2.marketShiftX, z: -42.2, left: -4.5, right: 4.5, east: true },
  { x: -55.6 + l2.marketShiftX, z: -37.65, left: -4.3, right: 4.25, east: false },
] as const;
export type MarketFront = (typeof marketFronts)[number];
export function windowBays({ left, right }: MarketFront) {
  const jambM = 1.31;
  return [
    [left, -jambM],
    [jambM, right],
  ] as const;
}

// Two short display cases below the shoppers' eye line. A broken row
// of stock leaves a sightline through both panes to the queue behind.
const shelfY = 1.078;
const rows = [
  [redDark, brick, schoolBusYellow, tealLight],
  [tealLight, navy, redDark, canvasTan],
];
export function windowStock(s: Sculpt, centreM: number, widthM: number, low: boolean) {
  const count = low ? 6 : 8;
  const halfBayM = widthM / 2;
  const stepM = (halfBayM - 0.26) / count;
  const depthM = 0.048;
  for (const [pane, inks] of rows.entries()) {
    const x = centreM + (pane - 0.5) * halfBayM;
    const shelfWidthM = halfBayM - 0.12;
    s.box(tealDark, [x, shelfY, depthM], [shelfWidthM, 0.085, 0.28]);
    s.box(brass, [x, shelfY, 0.195], [shelfWidthM, 0.045, 0.016]);
    for (let i = 0; i < count; i++) {
      if (i === pane + 2) continue;
      const u = x + (i + 0.5 - count / 2) * stepM;
      const ink = inks[Math.floor(i / 2)];
      const h = pane ? 0.22 + 0.07 * (i % 3) : 0.37;
      const base = shelfY + 0.042;
      if (pane) {
        const radius = stepM * 0.44;
        s.rod(ink, [u, base, depthM], [u, base + h, depthM], radius);
        s.rod(brass, [u, base + h, depthM], [u, base + h + 0.027, depthM], radius);
      } else {
        s.box(ink, [u, base + h / 2, depthM], [stepM * 0.94, h, 0.18]);
      }
      s.box(picketWhite, [u, base + h * 0.58, depthM + (pane ? stepM * 0.414 : 0.09)], [stepM * 0.73, 0.074, 0.012]);
    }
    const pendantY = 2.43;
    s.rod(navy, [x, 2.77, depthM], [x, pendantY, depthM], 0.014);
    s.rod(redDark, [x, pendantY - 0.14, depthM], [x, pendantY, depthM], 0.212, 0.058);
    s.egg(palette.windowGlow, [x, pendantY - 0.14, depthM], [0.157, 0.062, 0.157]);
  }
}

/** The shop floor behind both fronts, centred on the market: boards the trapped people stand on (y 0.55, as their ground), painted back walls and full shelves where nobody waits. */
export const marketRoomM = { x: -55.6 + l2.marketShiftX, z: -42.2 } as const;
export function marketRoom(s: Sculpt, low: boolean) {
  const floorM = 0.55,
    [west, north, east, south] = [-3.5, -4.25, 4.1, 4.4];
  for (let x = west, i = 0; x < east - 0.01; x += 0.95, i++)
    s.box(i % 2 ? canvasTan : '#c9a77c', [x + 0.475, floorM - 0.03, (north + south) / 2], [0.945, 0.06, south - north]);
  const wall = (centre: [number, number, number], size: [number, number, number]) => {
    s.box('#f0dcb4', centre, size);
    s.box(tealDark, [centre[0], floorM + 0.45, centre[2]], [size[0] + 0.03, 0.9, size[2] + 0.03]);
  };
  wall([west, 1.95, (north + south) / 2], [0.06, 2.8, south - north]);
  wall([(west + east) / 2, 1.95, north], [east - west, 2.8, 0.06]);
  const inks = [redDark, schoolBusYellow, tealLight, brick, picketWhite, navy];
  const rack = (x: number, z: number, length: number, alongX: boolean) => {
    const put = (u: number, y: number, size: number, h: number, depth: number, ink: string) =>
      s.box(ink, alongX ? [x + u, y, z] : [x, y, z + u], alongX ? [size, h, depth] : [depth, h, size]);
    const n = low ? Math.round(length * 1.6) : Math.round(length * 3);
    for (const [row, y] of [0.75, 1.3, 1.85, 2.4].entries()) {
      put(0, y, length, 0.05, 0.34, '#8a5a36');
      if (row === 3) continue;
      for (let i = 0; i < n; i++) {
        // Gaps where the shelves were already half cleared.
        if ((i * 7 + row * 3) % 5 === 0) continue;
        const h = 0.24 + 0.05 * ((i + row) % 3);
        put(((i + 0.5) / n - 0.5) * length, y + 0.025 + h / 2, (length / n) * 0.82, h, 0.24, inks[(Math.floor(i / 2) + row * 2) % inks.length]);
      }
    }
    for (const end of [-0.5, 0.5]) put(end * length, 1.5, 0.05, 1.95, 0.36, '#6d4429');
  };
  rack(west + 0.24, -2.6, 2.9, false);
  rack(-0.4, north + 0.24, 5.2, true);
}

// The terrace slab is part of the building kit. Its tile course follows
// the two fixed parasol stems. Keep a quiet central field for combat.
export const terrace = { x: -72.699, z: 15.76, widthM: 7.398, depthM: 18.72, topM: 0.192 };
export function mosaic(c: CanvasRenderingContext2D) {
  const { width, height } = c.canvas;
  const cols = 16,
    lines = 40;
  const dx = width / cols,
    dy = height / lines;
  const field = [palette.khaki, palette.khakiLight, palette.sidewalk, palette.khakiLight];
  c.fillStyle = navy;
  c.fillRect(0, 0, width, height);
  for (let col = 0; col < cols; col++)
    for (let row = 0; row < lines; row++) {
      const depth = Math.min(row, lines - 1 - row, col, cols - 1 - col);
      c.save();
      c.translate((col + 0.5) * dx, (row + 0.5) * dy);
      c.fillStyle = depth === 0 ? tealDark : depth === 1 ? tealLight : field[(row * col + row + col) % field.length];
      c.fillRect(1 - dx / 2, 1 - dy / 2, dx - 2, dy - 2);
      c.rotate(Math.PI / 4);
      const r = depth === 1 ? 10 : 4;
      c.fillStyle = depth === 1 ? canvasTan : navy;
      c.fillRect(-r, -r, r * 2, r * 2);
      c.restore();
    }
  for (const z of [-5.4, 5.4]) {
    c.save();
    c.translate(width * (0.5 + 0.746 / terrace.widthM), height * (0.5 + z / terrace.depthM));
    c.scale(width / terrace.widthM, height / terrace.depthM);
    for (const [ink, r] of [
      [tealDark, 1.58],
      [brass, 1.51],
      [redDark, 1.47],
      [tealDark, 1.19],
    ] as const) {
      c.fillStyle = ink;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = canvasTan;
    const petals = 24;
    for (let i = 0; i < petals; i++) {
      c.rotate((Math.PI * 2) / petals);
      c.beginPath();
      c.ellipse(1.31, 0, 0.117, 0.051, Math.PI / 4, 0, 2 * Math.PI);
      c.fill();
    }
    c.restore();
  }
}

// A sliced orange facing diagonally across the square. Mount it on
// the joint of the two cornices, above the survivor queue.
export function citrusBadge(s: Sculpt, low: boolean) {
  const centreY = 4.23,
    metalRadiusM = 0.824;
  const sides = low ? 24 : 40;
  for (const support of [-0.36, 0.36]) {
    s.box(tealDark, [support, 3.64, 0], [0.09, 0.86, 0.125]);
    s.box(brass, [support, 3.52, 0], [0.17, 0.05, 0.17]);
  }
  s.rod(tealDark, [0, centreY, -0.117], [0, centreY, 0.12], metalRadiusM, metalRadiusM, sides);
  const rind = [brass, redDark, palette.corgiOrangeLight, palette.picketWhite, palette.corgiOrange];
  let z = 0.12;
  for (const [index, ink] of rind.entries()) {
    const r = metalRadiusM - (index + 1) * 0.041;
    s.rod(ink, [0, centreY, z], [0, centreY, z + 0.023], r, r, sides);
    z += 0.023;
  }
  const segments = 8;
  for (let i = 0; i < segments; i++) {
    const a = (2 * Math.PI * (i + 0.25)) / segments;
    s.rod(canvasTan, [0, centreY, z], [0.61 * Math.cos(a), centreY + 0.61 * Math.sin(a), z], 0.035, 0.017, 5);
  }
  s.egg(picketWhite, [0, centreY, z], [0.092, 0.092, 0.034]);
  const stemY = centreY + metalRadiusM;
  s.rod(tealDark, [0, stemY - 0.18, 0], [0.13, stemY + 0.36, 0], 0.067, 0.038);
  for (const side of [-1, 1]) {
    const y = stemY + (side < 0 ? 0.035 : 0.18);
    s.egg(palette.foliageDark, [side * 0.306 + 0.06, y, 0.037], [0.329, 0.133, 0.098]);
    s.egg(palette.foliageLight, [side * 0.306 + 0.06, y + 0.04, 0.065], [0.31, 0.105, 0.08]);
  }
}
