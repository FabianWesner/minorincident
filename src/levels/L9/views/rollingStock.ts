import { Rng } from '../../../core/Rng';
import { Sculpt } from '../../../render/props/Sculpt';
import { trainTuning } from '../driving/trainLoop';

export const gauge = 0.79,
  railTop = 0.25,
  axleOffset = 0.77;
const soot = '#24202b',
  char = '#554551',
  iron = '#484453',
  steel = '#a09aa0',
  gold = '#ffd379',
  rust = ['#a95732', '#bf5934', '#783327'],
  livery = '#df4024',
  ember = '#ff7420',
  glass = '#b9e5ee';

/** Local +X is the nose. Wheels ride on the rail heads, outside frames carry the journals. */
function bogies(s: Sculpt, length: number, low: boolean) {
  const half = length / 2;
  s.box(iron, [0, 1.18, 0], [length - 0.2, 0.28, 2.94]);
  s.box(soot, [0, 0.86, 0], [length * 0.42, 0.55, 1.82], 0.08);
  for (const end of [-1, 1]) {
    s.box(iron, [end * (half + 0.18), 0.94, 0], [0.84, 0.24, 0.28]);
    s.box(steel, [end * (half + 0.52), 0.95, 0], [0.22, 0.32, 0.4]);
    const x = end * length * trainTuning.bogie;
    s.box(soot, [x, 0.97, 0], [2.5, 0.23, 2.43]);
    for (const k of [-1, 1]) {
      s.box(char, [x, 0.78, k * 1.11], [2.1, 0.2, 0.17]);
      for (const offset of [-axleOffset, axleOffset]) {
        const u = x + offset,
          y = railTop + 0.43,
          n = low ? 10 : 16;
        s.rod(steel, [u, y, k * 0.7], [u, y, k * 0.88], 0.43, 0.43, n);
        s.rod(soot, [u, y, k * 0.88], [u, y, k * 0.98], 0.365, 0.365, n);
        s.rod(steel, [u, y, k * 0.98], [u, y, k * 1.26], 0.156, 0.156, 8);
        if (!low) s.rod(rust[0], [u, y, k * 1.26], [u, y, k * 1.3], 0.1, 0.09, 6);
      }
      for (const y of [0.5, 0.6, 0.7]) s.box(steel, [x, y, k * 1.13], [0.59, 0.05, 0.22]);
    }
  }
}

function hood(s: Sculpt, g: Sculpt, low: boolean) {
  s.box(char, [-2.15, 2.5, 0], [10.6, 2.4, 2.15], 0.11);
  for (const k of [-1, 1]) {
    const z = k * 1.11;
    for (let i = 0; i < 8; i++) {
      const x = -6.72 + i * 1.29;
      s.box(
        [livery, rust[1], soot, char, rust[2], livery, soot, rust[0]][i],
        [x, 2.45, z],
        [1.24, 2.15, 0.095],
        0,
        k * (i === 3 ? 0.16 : 0.01),
      );
      s.box(i === 2 || i === 3 ? char : gold, [x, 1.79, z * 1.052], [1.23, 0.21, 0.045]);
      g.box(i % 3 ? '#ff6021' : '#9b2516', [x, 2.91, z * 1.06], [0.96, 0.79, 0.05]);
      for (let j = 0; j < 4; j++) s.box(soot, [x, 2.63 + j * 0.2, z * 1.1], [1, 0.137, 0.08]);
      if (!low) s.box(steel, [x + 0.41, 2.15, z * 1.09], [0.075, 0.23, 0.05]);
    }
    for (let x = -7; x < 3; x += 2) s.rod(steel, [x, 1.28, k * 1.41], [x, 2.22, k * 1.41], 0.035);
    s.rod(gold, [-7.02, 2.22, k * 1.41], [1.08, 2.22, k * 1.41], 0.044);
    s.rod(steel, [1, 2.22, k * 1.41], [2.76, 1.68, k * 1.41], 0.045);
  }
  for (const x of [-6, -4.2, 1.75]) {
    s.rod(steel, [x, 3.65, 0], [x, 3.86, 0], 0.82, 0.79, 14);
    s.rod(soot, [x, 3.86, 0], [x, 3.9, 0], 0.72, 0.72, 14);
    for (let i = -2; i <= 2; i++) s.box(char, [x + i * 0.22, 3.93, 0], [0.066, 0.07, 1.4 - i * i * 0.08]);
  }
  for (const x of [-2, -0.8]) {
    s.rod(iron, [x, 3.6, 0], [x - 0.2, 4.34, 0], 0.42, 0.34);
    s.rod(soot, [x - 0.2, 4.33, 0], [x - 0.22, 4.53, 0], 0.45, 0.43);
  }
}

export function locomotive(low: boolean) {
  const s = new Sculpt(8),
    g = new Sculpt(6);
  bogies(s, trainTuning.cars[0], low);
  hood(s, g, low);
  // Open cab with a divided windscreen, hot dashboard and torn edges of glass.
  s.box(livery, [4.89, 2.07, 0], [3.86, 1.54, 2.93], 0.12);
  s.box(char, [3.19, 3.49, 0], [0.41, 1.46, 2.93]);
  s.box(iron, [4.92, 4.39, 0], [4.32, 0.37, 3.18], 0.13);
  s.box(gold, [4.92, 4.23, 0], [4.38, 0.09, 3.2]);
  s.box(soot, [6.36, 2.96, 0], [0.7, 0.3, 2.81]);
  g.box(ember, [6.23, 3.13, 0], [0.55, 0.09, 2.64]);
  s.box(iron, [6.74, 3.56, 0], [0.18, 1.4, 0.15]);
  s.box(livery, [7.31, 1.96, 0], [1.35, 1.38, 2.35], 0.15);
  s.box(soot, [7.85, 0.78, 0], [0.28, 0.6, 2.85], 0, 0.067);
  for (const k of [-1, 1]) {
    const z = k * 1.42;
    s.box(gold, [4.94, 2.19, z * 1.04], [3.63, 0.32, 0.05]);
    for (const x of [4.52, 5.55, 6.69]) s.box(char, [x, 3.51, z], [0.16, 1.42, 0.15]);
    s.box(soot, [3.96, 2.81, z], [1, 2.56, 0.16]);
    s.box(rust[1], [3.96, 2.31, z * 1.06], [0.91, 1.45, 0.06]);
    s.box(steel, [3.63, 2.64, z * 1.09], [0.08, 0.33, 0.06]);
    s.rod(glass, [5.06, 4.22, z], [5.19, 3.81, z], 0.18, 0.01, 4);
    s.rod(glass, [6.72, 4.22, k * 0.87], [6.71, 3.67, k * 1.04], 0.24, 0.01, 4);
    s.rod(iron, [7.89, 2.25, k * 0.68], [8, 2.25, k * 0.68], 0.27);
    g.rod('#ffeba5', [8, 2.25, k * 0.68], [8.05, 2.25, k * 0.68], 0.19);
    for (let i = 0; i < 5; i++) s.rod(gold, [8.01, 1.39 + i * 0.14, 0], [8.01, 1.65 + i * 0.14, k * 0.96], 0.054, 0.054, 5);
    for (const y of [0.56, 0.83, 1.1]) s.box(steel, [7.33, y, z * 0.95], [0.81, 0.08, 0.36]);
    s.rod(gold, [7.72, 1.16, z], [7.54, 2.42, z], 0.048);
    s.rod(gold, [7.54, 2.42, z], [6.75, 2.67, z], 0.048);
  }
  return { body: s, glow: g };
}
export function wagon(kind: number, low: boolean): { body: Sculpt; glow: Sculpt } {
  const s = new Sculpt(8),
    g = new Sculpt(6),
    L = trainTuning.cars[1],
    half = L / 2 - 0.3;
  bogies(s, L, low);
  if (kind === 1) {
    // Gutted passenger coach: every window a black hole, fire behind most, the roof torn open over the middle.
    s.box(char, [0, 2.55, 0], [L - 0.6, 2.5, 2.9], 0.05);
    for (const k of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const x = -half + 0.9 + i * 1.45;
        s.box('#0d0b0c', [x, 2.9, k * 1.455], [1.0, 0.85, 0.02]);
        if (i % 3 !== 1) g.box(ember, [x, 2.7, k * 1.47], [0.85, 0.4 + (i % 2) * 0.25, 0.02]);
        else if (!low) s.box(glass, [x - 0.3, 3.15, k * 1.48], [0.14, 0.3, 0.02]);
      }
      s.box(rust[0], [-2, 1.7, k * 1.46], [5, 0.3, 0.02]);
    }
    s.box(soot, [-4.2, 3.9, 0], [4.2, 0.16, 2.8]);
    s.box(soot, [4.4, 3.9, 0], [3.8, 0.16, 2.8], 0, 0.05);
    g.box(ember, [0.1, 3.81, 0], [4.2, 0.06, 2.4]);
  } else if (kind === 2) {
    // Boxcar: blistered paint, one door torn off, flames inside.
    s.box(rust[1], [0, 2.7, 0], [L - 0.6, 2.8, 2.9]);
    for (const k of [-1, 1])
      for (let i = 0; i < 9; i++) s.box(i % 2 ? soot : rust[2], [-half + 0.6 + i * 1.4, 2.7, k * 1.46], [0.12, 2.7, 0.04]);
    s.box('#0d0b0c', [0, 2.5, -1.455], [2.8, 2.3, 0.02]);
    g.box(ember, [0, 2.1, -1.47], [2.4, 1.3, 0.02]);
    s.box(soot, [0, 4.15, 0], [L - 0.4, 0.14, 3.0]);
  } else {
    // Open gondola heaped with burning wreckage.
    s.box(rust[2], [0, 1.95, 0], [L - 0.6, 1.3, 2.9]);
    s.box('#1a1617', [0, 2.5, 0], [L - 1, 0.2, 2.6]);
    const rng = new Rng(kind, 'l9-train-heap');
    for (let i = 0; i < (low ? 6 : 14); i++)
      s.box(
        i % 3 ? soot : rust[i % 3],
        [-half + 1 + rng.next() * (L - 3), 2.7 + rng.next() * 0.6, (rng.next() - 0.5) * 2],
        [0.8 + rng.next() * 1.4, 0.3 + rng.next() * 0.6, 0.4 + rng.next() * 0.9],
        0,
        rng.next() * 3,
      );
    g.box(ember, [0, 2.65, 0], [L - 2, 0.06, 2.2]);
  }
  for (const k of [-1, 1]) {
    const z = k * 1.49;
    s.box(kind === 1 ? gold : iron, [0, 1.43, z], [L - 0.5, 0.14, 0.08]);
    if (kind === 1) {
      s.box(steel, [0, 3.54, z], [L - 0.58, 0.12, 0.08]);
      for (const x of [-2, 2]) s.rod(rust[0], [x, 3.8, z], [x * 0.64, 4.32, z * 0.91], 0.12, 0.06, 5);
    }
    if (kind === 3) for (let i = -5; i <= 5; i += 2) s.box(iron, [i, 1.98, z], [0.12, 1.32, 0.08]);
  }
  return { body: s, glow: g };
}
