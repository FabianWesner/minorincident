import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { palette } from '../../../data/palette';

const tyre = palette.uiDark,
  slate = palette.packEdge,
  ivory = palette.picketWhite,
  nickel = palette.shirtLight;
const red = palette.survivorRed,
  teal = palette.tealLight,
  oak = palette.woodWarm,
  maple = palette.windowGlow;
const benchTop = 1.073;
const rackY = 1.756;
const tubeDepth = 0.175;

/** A small step-through bike waiting on two J hooks. Keep the cycle
 * above the clear worktop and the open side of the stand walkable. */
function repairStand(s: Sculpt, compact: boolean) {
  const spokes = compact ? 7 : 12;
  const axle = (x: number): Point => [x, rackY, tubeDepth];
  for (const x of [-0.971, 0.03]) {
    const rim = (angle: number): Point => [x + 0.308 * Math.cos(angle), rackY + 0.308 * Math.sin(angle), tubeDepth];
    for (let i = 0; i < spokes; i++) {
      const angle = (2 * Math.PI * i) / spokes;
      s.rod(nickel, axle(x), rim(angle), 0.007, 0.006, 4);
      const half = angle + Math.PI / spokes;
      s.rod(tyre, rim(angle), rim(half), 0.041, 0.041, 7);
      s.rod(tyre, rim(half), rim(half + Math.PI / spokes), 0.041, 0.041, 7);
    }
    s.rod(nickel, [x, rackY, 0.03], [x, rackY, 0.249], 0.036);
    s.rod(tyre, [x, rackY - 0.053, 0.034], [x, rackY - 0.053, 0.225], 0.019);
    s.rod(tyre, [x, rackY - 0.053, 0.225], [x, rackY, 0.225], 0.019);
  }
  const crank: Point = [-0.517, 1.674, 0.223],
    saddle: Point = [-0.676, 2.139, 0.223],
    stem: Point = [-0.084, 2.163, 0.223];
  s.rod(teal, axle(-0.971), saddle, 0.022);
  s.rod(teal, axle(-0.971), crank, 0.023);
  s.rod(teal, saddle, crank, 0.034);
  s.rod(teal, crank, stem, 0.042);
  s.rod(teal, [-0.613, 1.976, 0.223], stem, 0.023);
  s.rod(teal, stem, axle(0.03), 0.031);
  s.rod(nickel, crank, [-0.517, 1.674, 0.256], 0.103);
  s.rod(tyre, [-0.517, 1.674, 0.256], [-0.426, 1.544, 0.264], 0.016);
  s.box(palette.schoolBusYellow, [-0.426, 1.544, 0.264], [0.12, 0.038, 0.091]);
  s.rod(nickel, saddle, [-0.712, 2.25, 0.223], 0.024);
  s.egg(tyre, [-0.687, 2.251, 0.223], [0.137, 0.048, 0.077], 8);
  s.rod(nickel, stem, [-0.017, 2.268, 0.224], 0.02);
  s.rod(tyre, [-0.017, 2.268, 0.11], [-0.017, 2.268, 0.345], 0.022);
  s.box(red, [-1.064, 2.144, 0.19], [0.41, 0.054, 0.178], 0.018);
  s.rod(nickel, axle(-0.971), [-1.178, 2.144, 0.188], 0.016);
}

function drawers(s: Sculpt) {
  for (const x of [-0.863, 0.864]) {
    s.box(tyre, [x, 0.68, 0.146], [0.843, 0.75, 0.322], 0.028);
    for (let i = 0; i < 4; i++) {
      const y = 0.412 + i * 0.176;
      s.box(x < 0 ? red : slate, [x, y, 0.307], [0.79, 0.157, 0.073], 0.021);
      s.box(nickel, [x, y + 0.036, 0.354], [0.532, 0.027, 0.028]);
      s.box(ivory, [x - 0.296, y - 0.015, 0.344], [0.088, 0.042, 0.014]);
    }
  }
  s.box(oak, [0, benchTop - 0.06, 0.199], [2.812, 0.12, 0.412], 0.013);
  s.box(maple, [0, benchTop - 0.014, 0.201], [2.816, 0.028, 0.426]);
  for (let i = 0; i < 3; i++) {
    const x = -1.108 + i * 0.172;
    s.rod([slate, red, ivory][i], [x, benchTop, 0.167], [x, benchTop + 0.249, 0.167], 0.074, 0.074, 10);
    s.rod(nickel, [x, benchTop + 0.236, 0.167], [x, benchTop + 0.26, 0.167], 0.079, 0.079, 10);
    s.box(ivory, [x, benchTop + 0.121, 0.236], [0.088, 0.084, 0.019]);
  }
  s.box(red, [0.95, benchTop + 0.124, 0.197], [0.49, 0.247, 0.268], 0.026);
  s.box(tyre, [0.95, benchTop + 0.172, 0.197], [0.505, 0.022, 0.278]);
  s.box(nickel, [0.95, benchTop + 0.174, 0.343], [0.103, 0.09, 0.019]);
  s.box(tyre, [0.95, benchTop + 0.251, 0.2], [0.254, 0.071, 0.06], 0.016);
}

/** Inner face of the west wall, under the eave of the original shell.
 * The shallow north return keeps the open corner readable after cutaway. */
export function workshop(compact: boolean) {
  const s = new Sculpt(8);
  s.box(slate, [0, 1.54, -0.062], [2.92, 2.62, 0.139]);
  for (let j = 0; j < 13; j++) s.box(j % 3 ? palette.woodWarm : palette.argyleGold, [0, 0.393 + j * 0.197, 0.011], [2.772, 0.186, 0.04]);
  for (const k of [-1, 1]) {
    s.box(ivory, [1.411 * k, 1.537, 0.082], [0.135, 2.58, 0.188], 0.017);
    s.box(slate, [1.411 * k, 0.447, 0.082], [0.159, 0.425, 0.221], 0.014);
    s.box(oak, [1.415 * k, 2.664, 0.309], [0.114, 0.134, 0.618]);
    s.rod(maple, [1.415 * k, 2.28, 0.122], [1.415 * k, 2.653, 0.55], 0.05, 0.05, 6);
  }
  s.box(ivory, [0, 2.841, 0.162], [3.277, 0.18, 0.475], 0.015);
  s.box(slate, [0, 2.962, 0.16], [3.395, 0.081, 0.605], 0.014);
  for (let j = 0; j < 13; j++)
    s.box(j % 3 ? palette.denim : palette.backpackBlue, [(j - 6) * 0.256, 3.012, 0.167], [0.249, 0.048, 0.572], 0.009);
  // A cut joist with the end of the shutter runner.
  s.box(slate, [1.396, 2.921, 0.817], [0.165, 0.193, 1.776]);
  s.box(ivory, [1.396, 2.811, 0.817], [0.19, 0.056, 1.776]);
  s.rod(oak, [1.396, 2.287, 0.1], [1.396, 2.835, 0.934], 0.061, 0.061, 6);
  for (let i = 0; i < 4; i++) {
    const x = 0.593 + 0.191 * i,
      y = 1.739 + Math.cos(i) * 0.126;
    s.rod(nickel, [x, y, 0.104], [x, 2.237, 0.104], 0.025);
    s.rod(i % 2 ? red : slate, [x, y - 0.122, 0.104], [x, y + 0.129, 0.104], 0.052);
    s.box(nickel, [x, 2.19, 0.104], [0.156, 0.088, 0.066], 0.023);
    s.box(tyre, [x, 2.062, 0.069], [0.139, 0.037, 0.113]);
  }
  s.box(oak, [0.851, 2.369, 0.091], [0.982, 0.074, 0.166]);
  s.box(tyre, [0, 2.621, 0.245], [1.532, 0.117, 0.273], 0.021);
  repairStand(s, compact);
  drawers(s);
  return s;
}
