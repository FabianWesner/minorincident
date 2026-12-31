import { Mesh, type Group } from 'three/webgpu';
import { palette } from '../../data/palette';
import { Sculpt } from '../props/Sculpt';
import type { Shape } from './LooseBodies';

export const fruit: Shape = { radius: 0.088, height: 0.088, mass: 0.17, bounce: 0.34, drag: 1.65, roll: 'sphere', cue: 'prop.sandbag' };
export const looseShapes = {
  red: fruit,
  gold: fruit,
  green: fruit,
  plum: fruit,
  ball: { radius: 0.164, height: 0.164, mass: 0.29, bounce: 0.78, drag: 0.99, roll: 'sphere', cue: 'prop.plastic' },
  can: { radius: 0.088, height: 0.053, mass: 0.035, bounce: 0.46, drag: 1.84, roll: 'cylinder', cue: 'prop.metal' },
  flask: { radius: 0.176, height: 0.096, mass: 0.46, bounce: 0.21, drag: 2.45, roll: 'cylinder', cue: 'prop.metal' },
  carton: { radius: 0.204, height: 0.036, mass: 0.12, bounce: 0.08, drag: 4.9, cue: 'prop.sandbag' },
} satisfies Record<string, Shape>;
export type Kind = keyof typeof looseShapes;
const inks = ['red', 'gold', 'green', 'plum'] as const;
export const colors = { red: palette.survivorRed, gold: palette.schoolBusYellow, green: palette.foliageLight, plum: palette.redDark };
export interface Drop {
  kind: Kind;
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

/** Original tiled-market spiral, opened just enough for non-overlapping contact discs at rest. */
export function marketSpill(low: boolean) {
  const drops: (Drop & { kind: keyof typeof colors })[] = [];
  const count = low ? 17 : 29;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    let x = -46.36 + 0.76 * Math.cos(i * 2.4) - 0.58 * t;
    let z = -43.82 + 2.71 * t * t + 0.21 * Math.sin(i * 3.1);
    const scale = 1 + 0.14 * Math.cos(i * 3);
    for (let n = 0; n < 16; n++) {
      if (drops.every(d => Math.hypot(d.x - x, d.z - z) >= (scale + d.scale) * fruit.radius + 0.005)) break;
      x += 0.047 * Math.sin(n * 1.7);
      z += 0.052;
    }
    drops.push({ x, z, scale, yaw: i * 2.4, kind: inks[i % 4] });
  }
  return drops;
}

export function model(kind: Kind, low: boolean) {
  const s = new Sculpt(low ? 7 : 11);
  if (kind === 'can' || kind === 'flask') {
    const bottle = kind === 'flask',
      r = bottle ? 0.096 : 0.053,
      l = bottle ? 0.199 : 0.084;
    s.rod(bottle ? '#248165' : '#d54233', [0, 0, -l], [0, 0, l], r, r);
    for (const sign of [-1, 1]) {
      s.rod('#e3daca', [0, 0, sign * l], [0, 0, sign * (l + 0.009)], r * 0.91, r * 0.91);
      s.rod('#ffe4a0', [0, 0, sign * l * 0.38], [0, 0, sign * l * 0.59], r * 1.01, r * 1.01);
    }
    if (bottle) s.rod('#84959b', [0, 0, l], [0, 0, l + 0.05], 0.066);
  } else if (kind === 'carton') {
    s.box('#b77943', [0, 0, 0], [0.402, 0.071, 0.286]);
    s.box('#eab377', [0, 0.03, 0], [0.393, 0.014, 0.279]);
    s.box('#945129', [0, 0.037, 0], [0.06, 0.006, 0.28]);
    s.box('#fff2c9', [0.118, 0.038, 0], [0.09, 0.006, 0.11], 0, 0.15);
  } else if (kind === 'ball') {
    s.egg('#ff8243', [0, 0, 0], [0.164, 0.164, 0.164], low ? 10 : 16);
    for (const sign of [-1, 1]) s.rod('#fff1ca', [0, 0.043 * sign, 0], [0, 0.068 * sign, 0], 0.161, 0.151, 14);
  } else {
    s.profile(
      colors[kind],
      [0, 0, 0],
      [
        [-0.088, 0.017, 0.017],
        [-0.068, 0.057, 0.058],
        [-0.022, 0.083, 0.08],
        [0.027, 0.088, 0.087],
        [0.065, 0.064, 0.066],
        [0.08, 0.032, 0.034],
        [0.069, 0.005, 0.005],
      ],
    );
    s.rod('#693c29', [0, 0.066, 0], [0.012, 0.098, 0.002], 0.008, 0.005, 5);
    s.egg(palette.foliageDark, [0.036, 0.084, 0], [0.038, 0.009, 0.019], 6);
  }
  return s.geometry();
}

// Mirrors the local anchors of spill.py sale() and lost(). Never remove fruit on the racks.
export const shelfSpill: Drop[] = Array.from({ length: 7 }, (_, i) => ({
  kind: i % 2 ? 'gold' : 'red',
  x: 0.892 * Math.sin(1.37 * i),
  z: 1.173 - 0.387 * Math.cos(i * 2.381),
  scale: 0.96,
  yaw: i,
}));
export const luggageSpill: Drop[] = [{ kind: 'flask', x: 0.452, z: 0.307, scale: 1, yaw: 0 }];
export function separateSpill(root: Group, kind: 'rack' | 'case') {
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const g = node.geometry,
      p = g.getAttribute('position'),
      index = g.index;
    if (!index) return;
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3,
        z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      const y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
      const remove =
        kind === 'rack'
          ? y < 0.19 && shelfSpill.some(d => (x - d.x) ** 2 + (z - d.z) ** 2 < 0.091 ** 2)
          : Math.abs(x - 0.452) < 0.099 && z > 0.1 && y < 0.21;
      if (!remove) kept.push(a, b, c);
    }
    if (kept.length !== index.count) g.setIndex(kept);
  });
}
