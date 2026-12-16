import type { Placement } from '../../../content/districts/types';
import { palette } from '../../../data/palette';
import { Sculpt, type Point } from '../../../render/props/Sculpt';

const { denim, canvasTan, brick, backpackTeal, brass, leather, navySeam } = palette;
const flags = [brick, canvasTan, denim, canvasTan, backpackTeal];
const gate = { depth: 0.41, width: 0.32, sag: 0.379 };

function pennant(s: Sculpt, a: Point, b: Point, tip: Point, tone: string) {
  const corner: Point = [tip[0] + 0.019, tip[1] - 0.016, tip[2] - 0.01];
  s.sheet(
    tone,
    [
      [a, b],
      [tip, corner],
    ],
    [1, 0.74],
  );
  s.sheet(
    tone,
    [
      [b, a],
      [corner, tip],
    ],
    [0.78, 0.6],
  );
}

/** A broken span of the fair bunting caught on the last barricades.
 * Poles terminate inside existing barriers. No new obstacle across the lane. */
function strand(s: Sculpt, from: Point, to: Point, low: boolean) {
  const dx = to[0] - from[0],
    dz = to[2] - from[2];
  const n = Math.ceil(Math.hypot(dx, dz) / gate.depth);
  const at = (t: number): Point => [from[0] + dx * t, from[1] + (to[1] - from[1]) * t - gate.sag * Math.sin(Math.PI * t), from[2] + dz * t];
  for (let i = 0; i < n; i++) {
    const a = at(i / n),
      b = at((i + 1) / n);
    s.rod(leather, a, b, 0.018, 0.018, low ? 3 : 5);
    if (i % 7 === 1 || i % 11 === 5) continue;
    const c = at((i + 0.5) / n);
    const tip: Point = [c[0] + 0.167, c[1] - gate.width - 0.118 * Math.sin(i), c[2] + 0.123];
    pennant(s, a, at((i + 0.83) / n), tip, flags[i % flags.length]);
  }
}

function brokenGate(s: Sculpt, ends: Placement[], low: boolean) {
  const tops = ends.map((end, i): Point => {
    const [x, , z] = end.position;
    const tip: Point = [x + 0.153, i === 0 ? 3.18 : 1.602, z - 0.228];
    s.rod(navySeam, [x, 0.07, z], tip, 0.069, 0.049, low ? 6 : 9);
    s.egg(brass, tip, [0.091, 0.122, 0.091], 8);
    return tip;
  });
  strand(s, tops[0], tops[1], low);
}

/** Striped sailcloth snagged over a pallet. Shared seams keep each pair of
 * torn strips together even at grazing angles. */
function tornSail(s: Sculpt, p: Placement) {
  const [x, , z] = p.position;
  const h = p.visualAabb.max[1] + 0.02;
  const fold = (u: number) => 0.042 * Math.sin(17 * u);
  const side = (u: number, drop: number): Point[] => [
    [x + u, h + 0.055 + fold(u), z - 0.593],
    [x + u, h + 0.059 + fold(u), z + 0.081],
    [x + u + 0.059, h + fold(u), z + 0.721],
    [x + u + 0.119, h * drop, z + 0.854 + 0.081 * Math.sin(u * 11)],
  ];
  for (let i = 0; i < 12; i++) {
    const tone = Math.floor(i / 2) % 2 ? brick : canvasTan;
    const a = side(-0.81 + i * 0.135, 0.29 + Math.sin(i) * 0.163);
    const b = side(-0.81 + (i + 1) * 0.135, 0.29 + Math.sin(i + 1) * 0.163);
    const rows = a.map((point, j) => [point, b[j]]);
    s.sheet(tone, rows, [0.81, 1, 0.846, 0.594]);
    s.sheet(
      tone,
      rows.map(([l, r]) => [r, l]),
      [0.693, 0.82, 0.629, 0.49],
    );
  }
  s.rod(leather, [x - 0.998, h + 0.079, z - 0.593], [x + 1.052, h + 0.079, z - 0.593], 0.053);
}

export function oldIntake(placements: readonly Placement[], low: boolean) {
  const s = new Sculpt();
  const pallets = placements.filter(p => p.assetId === 'prop.sandbag-pallet');
  const west = pallets.filter(p => p.position[0] < -32).sort((a, b) => a.position[2] - b.position[2]);
  const north = pallets.filter(p => p.position[2] < -12).sort((a, b) => a.position[0] - b.position[0]);
  const south = pallets.filter(p => p.position[2] > 17).sort((a, b) => b.position[0] - a.position[0]);
  for (const row of [west.slice(1), north, south]) {
    if (row.length < 2) continue;
    brokenGate(s, row.slice(0, 2), low);
    tornSail(s, row[0]);
  }
  return s;
}
