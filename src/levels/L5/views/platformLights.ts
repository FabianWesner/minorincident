import { palette } from '../../../data/palette';
import { footprint } from '../../../render/LightField';
import { Sculpt } from '../../../render/props/Sculpt';

const { tealDark, navySeam, brass, windowGlow, picketWhite, backpackTeal } = palette;
const tierDepth = 2.03;
const sides = [-1, 1];
const lanternHeight = 3.64;
const lanternOffset = 1.15;

/** An enamel fan with copper ribs above each tiled return. The globes
 * are set back from the moving grille and the route down the steps. */
export function platformLights(s: Sculpt, x: number, front: number) {
  const centre = 2.99;
  const z = front - tierDepth + 0.12;
  const radius = 1.08;
  s.box(navySeam, [x, centre, z], [2.26, 0.18, 0.18]);
  for (const [r, ink, inset] of [
    [radius, brass, 0],
    [1, tealDark, 0.052],
    [0.63, backpackTeal, 0.09],
  ] as const) {
    s.rod(ink, [x, centre, z - 0.17], [x, centre, z + inset], r, r, 28);
  }
  for (let i = 0; i < 9; i++) {
    const theta = (i * Math.PI) / 8;
    const dx = Math.cos(theta),
      dy = Math.sin(theta);
    s.rod(brass, [x, centre, z + 0.115], [x + dx, centre + dy, z + 0.115], 0.031);
    s.egg(picketWhite, [x + dx * 0.83, centre + dy * 0.83, z + 0.13], [0.061, 0.061, 0.046], 6);
  }
  s.rod(brass, [x, centre, z], [x, centre, z + 0.19], 0.28);
  s.rod(windowGlow, [x, centre, z + 0.19], [x, centre, z + 0.21], 0.209);
  for (const side of sides) {
    const post = x + side * 0.94;
    s.rod(tealDark, [post, 1.42, z - 0.05], [post, 3.06, z - 0.05], 0.143, 0.092);
    s.egg(brass, [post, 3.09, z - 0.05], [0.141, 0.158, 0.141]);
    s.rod(brass, [post, 1.64, front - 0.12], [post, 1.64, z], 0.053);
  }
  const lampZ = front - lanternOffset;
  s.profile(
    tealDark,
    [x, 0, lampZ],
    [
      [1.44, 0.32, 0.32],
      [1.76, 0.23, 0.23],
      [1.88, 0.14, 0.14],
      [3.04, 0.116, 0.116],
      [3.28, 0.36, 0.36],
    ],
  );
  s.rod(brass, [x, 3.26, lampZ], [x, 3.34, lampZ], 0.38);

  s.rod(tealDark, [x, 3.94, lampZ], [x, 4.18, lampZ], 0.32, 0.046);
}

export function lampGlass(offset: number, front: number) {
  const s = new Sculpt();
  for (const side of sides) {
    const x = side * offset;
    s.egg(windowGlow, [x, lanternHeight, front - lanternOffset], [0.37, 0.43, 0.37]);
    for (const n of sides) s.egg(windowGlow, [x + n * 0.983, 1.96, front - 0.126], [0.166, 0.216, 0.166]);
  }
  return s.geometry();
}

export function entrancePools(x: number, z: number, offset: number, front: number) {
  return sides.map(side =>
    footprint({
      type: 'point',
      color: 'light_window_warm',
      intensity: 7.3,
      range: 5.2,
      flicker: 'none',
      shadow: 'none',
      position: [x + side * offset, lanternHeight, z + front - lanternOffset],
      direction: [0, -1, 0],
    }),
  );
}
