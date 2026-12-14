import { palette } from '../../../data/palette';
import { Sculpt, type Point } from '../../../render/props/Sculpt';

const { tealDark, picketWhite, schoolBusYellow, survivorRed, brass } = palette;
// Portico dimensions from the municipal clock and columns, in hall-local metres.
export const hall = { x: -30, z: -28.16 };
const cornice = { height: 7.59, front: 6.96, half: 4.02 };
const ribbons = [schoolBusYellow, tealDark, picketWhite, survivorRed, schoolBusYellow];
const hems = [0, 0.06, 0.4, 0.61, 0.94, 1];

/** Pleats run from the point of suspension to the deep scalloped hem. */
function swag(s: Sculpt, from: number, to: number, drop: number) {
  const segments = 24;
  const rows = hems.map(edge =>
    Array.from({ length: segments + 1 }, (_, i): Point => {
      const t = 1 - i / segments;
      const arc = Math.sin(Math.PI * t);
      const pleat = i % 2 ? 0.088 : 0;
      const depth = 0.08 + arc * (0.32 + edge * 0.68) * drop;
      return [from + (to - from) * t, cornice.height - depth, cornice.front + pleat + arc * 0.12];
    }),
  );
  for (const [i, colour] of ribbons.entries()) s.sheet(colour, [rows[i], rows[i + 1]], [0.85, 1]);
}

export function fairDrapery() {
  const s = new Sculpt(8);
  const { height, front, half } = cornice;
  const inner = 2.14;
  swag(s, -inner, inner, 1.77);
  for (const side of [-1, 1]) {
    swag(s, side < 0 ? -half : inner, side < 0 ? -inner : half, 1.02);
    for (const x of [side * inner, side * half]) {
      s.rod(brass, [x, height, front - 0.26], [x, height, front + 0.17], 0.12);
      s.egg(schoolBusYellow, [x, height, front + 0.19], [0.19, 0.19, 0.1]);
    }
    // Long split tails pulled back to the outside column, leaving the steps clear.
    const pleats = 10;
    const tail = (width: number, x: number, y: number, z: number, split = 0) =>
      Array.from({ length: pleats + 1 }, (_, i): Point => {
        const f = i / pleats - 0.5;
        return [side * x - f * width, y - Math.abs(f) * split, z + (i % 2) * 0.074];
      });
    const waist = 3.29;
    s.sheet(
      survivorRed,
      [
        tail(1.13, 3.32, height, front - 0.23),
        tail(0.94, 3.45, 5.51, 6.68),
        tail(0.47, waist, 3.26, 6.49),
        tail(1.02, waist, 1.32, 6.68, 0.88),
      ],
      [0.52, 1, 0.67, 1],
    );
    s.box(brass, [side * waist, 3.26, 6.55], [0.65, 0.21, 0.14]);
  }
  return s;
}
