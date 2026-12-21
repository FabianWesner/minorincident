import { palette } from '../../../data/palette';
import { Rng } from '../../../core/Rng';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { cure } from '../district';
import { cureHangar } from '../data/story';
import type { Section } from './roadPrint';

const fanAngle = 2.39996,
  vergeBufferM = 2.15,
  clumpsPerChunk = 420;
function tuft(s: Sculpt, x: number, z: number, h: number, angle: number, dry: boolean, low: boolean) {
  for (let k = 0; k < (low ? 3 : 5); k++) {
    const t = k * fanAngle + angle,
      u = Math.cos(t),
      v = Math.sin(t);
    const y = h * (k % 2 ? 0.68 : 1);
    const base: Point = [x + u * 0.06, 0, z + v * 0.06];
    const bend: Point = [x + y * u * 0.42, y * 0.87, z + y * v * 0.42];
    const end: Point = [x + y * u, y * 0.72, z + y * v];
    const edge = (p: Point, w: number): Point => [p[0] + v * w, p[1], p[2] - u * w];
    const stalk = dry ? (k % 2 ? palette.khaki : palette.canvasTan) : k % 2 ? palette.apronSage : palette.foliageLight;
    s.sheet(
      stalk,
      [
        [edge(base, 0.104), edge(base, -0.104)],
        [edge(bend, 0.135), edge(bend, -0.135)],
        [edge(end, 0.024), edge(end, -0.024)],
      ],
      [0.44, 1.14, 0.89],
    );
  }
}

/** Seed the ditch and headland per chunk. Keep the whole spray outside paved paths and lab. */
export function sheaves(paths: Section[], west: number, low: boolean) {
  const s = new Sculpt(),
    rng = new Rng(west, 'headland');
  const end = west + cure.chunkSize;
  const local = paths.filter(({ a, b, width }) => Math.max(a[0], b[0]) + width >= west && Math.min(a[0], b[0]) - width <= end);
  const { min, max } = cureHangar;
  for (let i = 0; i < clumpsPerChunk; i++) {
    const x = west + rng.next() * cure.chunkSize,
      z = Math.floor(rng.next() * 198) - 87 + 0.41;
    if (x > min.x - 1 && x < max.x + 1 && z > min.z - 1 && z < max.z + 1) continue;
    if (
      local.some(({ a, b, width }) => {
        const r = width / 2 + vergeBufferM;
        return (
          x >= Math.min(a[0], b[0]) - r && x <= Math.max(a[0], b[0]) + r && z >= Math.min(a[1], b[1]) - r && z <= Math.max(a[1], b[1]) + r
        );
      })
    )
      continue;
    const dry = x < cure.regions[1].envelope[0][0] || x > cure.regions[4].envelope[0][0] || rng.next() < 0.25;
    const longGrass = dry ? i % 6 === 0 : rng.next() < 0.38;
    const spread = longGrass ? 2.67 : 1.37;
    for (let k = 0; k < (longGrass ? 7 : 3); k++) {
      const px = x + (rng.next() - 0.5) * spread,
        pz = z + (rng.next() - 0.5) * 0.78;
      const height = 0.29 + (longGrass ? 0.59 : 0.4) * rng.next() ** 2;
      tuft(s, px, pz, height, rng.next() * Math.PI, dry, low);
      if (longGrass && k % 2 === 0) {
        const head = height * 0.8;
        s.profile(
          dry ? palette.khaki : palette.apronSage,
          [px, 0, pz],
          [
            [0, 0.023, 0.023],
            [head - 0.042, 0.016, 0.016],
          ],
          3,
          undefined,
          false,
        );
        s.profile(
          k ? (dry ? '#ffae32' : '#ff485f') : palette.bone,
          [px, head, pz],
          [
            [-0.085, 0, 0],
            [0, 0.154, 0.131],
            [0.115, 0, 0],
          ],
          low ? 4 : 6,
        );
      }
    }
  }
  return s;
}

// A low stone footing and split timber floor remain when the roof cuts away.
export function boards(house: boolean, burned: boolean) {
  const s = new Sculpt();
  const w = house ? 8 : 7,
    d = house ? 7 : 8,
    opening = house ? 1.8 : 2.8;
  const timber = burned
    ? [palette.navySeam, palette.pantsDark, palette.pantsCargo]
    : [palette.trouserLight, palette.khakiSeam, palette.trouser];
  s.box(palette.uiDark, [0, 0.008, 0], [w, 0.021, d]);
  const rows = 22,
    step = d / rows;
  for (let i = 0; i < rows; i++) {
    const split = (((i % 5) - 2) * w) / 8,
      z = step * (i + 0.5) - d / 2;
    for (const side of [-1, 1]) {
      s.box(timber[(i + side + 1) % 3], [(split + (side * w) / 2) / 2, 0.021, z], [w / 2 - side * split - 0.017, 0.019, step - 0.023]);
      s.box(palette.trouserSeam, [side * (w / 2 - 0.08), 0.032, z], [0.043, 0.01, 0.046]);
    }
  }
  const wing = (w - opening) / 2;
  for (const side of [-1, 1]) {
    s.box(palette.pantsDark, [(side * w) / 2, 0.115, 0], [0.245, 0.23, d]);
    s.box(palette.hairSilver, [0, 0.034, (side * d) / 2], [opening, 0.053, 0.3]);
    for (const end of [-1, 1]) {
      const x = (end * (opening + wing)) / 2,
        z = (side * d) / 2;
      s.box(palette.pantsDark, [x, 0.125, z], [wing, 0.25, 0.24]);
      s.box(palette.silver, [x, 0.271, z], [wing, 0.065, 0.27]);
    }
  }
  return s;
}

/** The pool of light below the observation platform needs a visible source. */
export function towerLamps() {
  const s = new Sculpt(6);
  for (const side of [-1, 1]) {
    const z = side * 1.18;
    s.rod(palette.navy, [-1.16, 4.76, z], [-1.16, 5.25, z], 0.054);
    s.box(palette.navy, [-1.16, 5.29, z], [0.25, 0.31, 0.48], 0.045);
    s.box(palette.bandage, [-1.295, 5.29, z], [0.044, 0.21, 0.39], 0.015);
    s.box(palette.brass, [-1.27, 5.455, z], [0.34, 0.038, 0.51]);
    for (const k of [-1, 1]) s.box(palette.navy, [-1.325, 5.29, z + k * 0.084], [0.024, 0.24, 0.019]);
  }
  return s;
}

/** Painted islands at the quarantine uprights and a forward lane through the open centre. */
export function gateMarkings() {
  const s = new Sculpt();
  for (const side of [-1, 1]) {
    for (const z of [1.75, 4]) {
      s.box(palette.uiDark, [0, 0.02, side * z], [1.8, 0.008, 1.05]);
      for (let i = -2; i <= 2; i++)
        s.box(palette.schoolBusYellow, [i * 0.32, 0.028, side * z], [0.16, 0.006, 1], 0, side * 0.38);
    }
    s.box(palette.picketWhite, [-1, 0.024, side * 1.13], [9, 0.008, 0.12]);
    for (const x of [-4.3, -2.5, -0.7, 1.1, 2.9])
      s.box(palette.picketWhite, [x, 0.024, side * 0.39], [0.28, 0.008, 1.07], 0, -side * 0.7);
  }
  return s;
}
