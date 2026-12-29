import { highwayRail } from '../../../render/assets/highwayRailJoints';
import type { StaticCollider } from '../../../content/districts/types';
import { palette } from '../../../data/palette';
import type { Point, Sculpt } from '../../../render/props/Sculpt';

type Bounds = StaticCollider['aabb'];
const { navy, navySeam, brass, windowGlow, silver, khaki, khakiLight, khakiSeam, schoolBusYellow, brick } = palette;
const sides = [-1, 1];

/** The yard fence follows each surveyed span separately. All four gates
 * stay open. Plinth, rails, uprights and finials face out on either axis. */
export function stationFence(s: Sculpt, { min, max }: Bounds) {
  const horizontal = max[0] - min[0] > max[2] - min[2];
  const length = horizontal ? max[0] - min[0] : max[2] - min[2];
  const steps = Math.ceil(length / 2.63),
    span = length / steps;
  function point(along: number, y: number): Point {
    return horizontal ? [min[0] + along, y, (min[2] + max[2]) / 2] : [(min[0] + max[0]) / 2, y, min[2] + along];
  }
  function rail(paint: string, run: number, y: number, width: number, height: number, depth: number) {
    s.box(paint, point(run, y), horizontal ? [width, height, depth] : [depth, height, width]);
  }
  for (let i = 0; i <= steps; i++) {
    const u = i * span;
    const terminal = i === 0 || i === steps;
    rail(navy, u, 0.941, 0.116, 1.882, 0.116);
    if (terminal) {
      rail(brick, u, 0.816, 0.281, 1.632, 0.281);
      rail(khakiLight, u, 1.648, 0.344, 0.122, 0.344);
      rail(navy, u, 1.812, 0.18, 0.245, 0.18);
      rail(windowGlow, u, 1.824, 0.189, 0.146, 0.19);
      rail(brass, u, 1.957, 0.238, 0.063, 0.238);
    } else {
      rail(navySeam, u, 0.238, 0.177, 0.476, 0.177);
      rail(brass, u, 1.811, 0.152, 0.068, 0.152);
      rail(navySeam, u, 1.914, 0.143, 0.087, 0.143);
    }
    if (i === steps) break;
    const mid = u + span / 2;
    rail(navySeam, mid, 0.202, span, 0.404, 0.139);
    rail(navy, mid, 0.427, span, 0.084, 0.162);
    rail(navy, mid, 1.428, span, 0.062, 0.083);
    rail(navy, mid, 1.752, span, 0.105, 0.093);
    rail(brass, mid, 1.783, span, 0.023, 0.102);
    const bars = Math.ceil(span / 0.22);
    for (let b = 1; b < bars; b++) {
      const at = u + (b * span) / bars;
      rail(navy, at, 1.104, 0.035, 1.288, 0.039);
      if (b % 2 === 0) rail(brass, at, 1.588, 0.071, 0.091, 0.068);
    }
    rail(navy, mid, 0.874, span * 0.36, 0.498, 0.071);
    for (const k of sides) {
      const pennant = point(mid, 1.034);
      pennant[horizontal ? 2 : 0] += k * 0.041;
      s.rod(brass, pennant, [pennant[0], 0.73, pennant[2]], 0.14, 0.033, 5);
    }
  }
}

/** Each heavy panel has a shoe, two lifting eyes, pressed seams, recessed
 * face, enamel stripe and a two-sided warning board every third bay. */
export function blastWall(s: Sculpt, { min, max }: Bounds) {
  const x = (min[0] + max[0]) / 2,
    z = (min[2] + max[2]) / 2;
  const depth = max[2] - min[2],
    height = max[1],
    width = max[0] - min[0];
  const numbered = Math.round(Math.abs(z) / depth) % 3 === 1;
  s.box(khakiSeam, [x + 0.3, 0.172, z], [1.4, 0.345, depth], 0.055);
  s.box(khaki, [x, height / 2, z], [width, height, depth], 0.045);
  s.box(navySeam, [x, height - 0.043, z], [width + 0.092, 0.135, depth + 0.051]);
  s.box(silver, [x, height + 0.041, z], [width + 0.13, 0.066, depth + 0.021]);
  for (const k of sides) {
    const face = x + (k * width) / 2;
    s.box(khakiLight, [face, 1.885, z], [0.021, 2.427, depth - 0.188]);
    s.box(navy, [face + k * 0.025, 0.788, z], [0.064, 0.346, depth]);
    s.box(schoolBusYellow, [face + k * 0.066, 0.796, z], [0.027, 0.149, depth - 0.214]);
    for (const end of sides) {
      const offset = z + end * (depth / 2 - 0.08);
      s.box(khakiSeam, [face, 1.75, offset], [0.084, 3.126, 0.081]);
      s.box(navySeam, [face + k * 0.027, 2.974, z + end * 0.422], [0.043, 0.093, 0.147]);
    }
    if (numbered) {
      s.box(navy, [face + k * 0.031, 2.128, z], [0.094, 0.95, depth - 0.334]);
      s.box(schoolBusYellow, [face + k * 0.089, 2.409, z], [0.029, 0.19, depth - 0.452]);
      for (let j = 0; j < 3; j++) s.box(silver, [face + k * 0.088, 2.164 - j * 0.112, z - 0.07 * j], [0.035, 0.051, 0.723 - j * 0.139]);
    } else {
      for (const y of [1.207, 2.784]) s.box(khakiSeam, [face, y, z], [0.038, 0.033, depth - 0.076]);
    }
  }
}

/** Continuous coiled barrier drawn on the long axis of its obstacle.
 * Short lengths sag between painted stanchions. */
export function cordon(s: Sculpt, { min, max }: Bounds) {
  const x = (min[0] + max[0]) / 2;
  const runs = Math.ceil((max[2] - min[2]) / 3.7);
  const bay = (max[2] - min[2]) / runs;
  const turns = 5,
    steps = 12 * turns,
    radius = 0.343;
  for (let i = 0; i <= runs; i++) {
    const start = min[2] + bay * i;
    s.box(navy, [x, 0.445, start], [0.073, 0.89, 0.076]);
    s.box(schoolBusYellow, [x, 0.742, start], [0.089, 0.168, 0.093]);
    s.box(khakiSeam, [x, 0.074, start], [0.629, 0.148, 0.213]);
    if (i === runs) break;
    s.box(navySeam, [x, 0.492, start + bay / 2], [0.037, 0.039, bay]);
    let previous: Point = [x, 0.88, start];
    for (let j = 1; j <= steps; j++) {
      const t = j / steps,
        angle = t * Math.PI * 2 * turns;
      const next: Point = [x + radius * Math.sin(angle), 0.537 - 0.1 * Math.sin(Math.PI * t) + radius * Math.cos(angle), start + bay * t];
      s.rod(j % 12 < 4 ? silver : navySeam, previous, next, 0.024, 0.024, 4);
      previous = next;
    }
  }
}

export function quay(s: Sculpt, { min, max }: Bounds) {
  const x = (min[0] + max[0]) / 2,
    z = (min[2] + max[2]) / 2;
  const length = max[2] - min[2];
  const bays = Math.ceil(length / 3.2);
  s.box(khakiSeam, [x, 0.175, z], [0.508, 0.35, length]);
  for (const y of [0.387, 0.842]) s.box(navy, [x, y, z], [0.142, 0.092, length]);
  for (let i = 0; i <= bays; i++) {
    const at = min[2] + (i * length) / bays;
    s.box(navy, [x, 0.488, at], [0.193, 0.87, 0.193]);
    s.box(brass, [x, 0.89, at], [0.223, 0.096, 0.221]);
    s.box(khakiLight, [x, 0.216, at], [0.544, 0.432, 0.39]);
    if (i % 3 === 0) {
      s.box(navy, [x, 1.09, at], [0.236, 0.361, 0.236]);
      s.box(windowGlow, [x, 1.073, at], [0.247, 0.21, 0.247]);
      s.box(navySeam, [x, 1.295, at], [0.301, 0.107, 0.301]);
    }
    if (i === bays) break;
    for (let j = 1; j < 6; j++) {
      s.box(navySeam, [x, 0.626, at + (j * length) / bays / 6], [0.044, 0.43, 0.045]);
    }
  }
}

export function spanRail(s: Sculpt, { min, max }: Bounds) {
  highwayRail(s, [(max[0] + min[0]) / 2, (max[1] + min[1]) / 2, (max[2] + min[2]) / 2], max[0] - min[0]);
}
