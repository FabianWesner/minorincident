import { palette } from '../../../data/palette';
import { footprint } from '../../../render/LightField';
import { Sculpt } from '../../../render/props/Sculpt';

// Coordinates relative to the blank bay between the arched windows.
export const badgeBay = { x: -149, z: -5.474, width: 3.432, height: 1.181, centre: 1.59, relief: 0.13 };
const lampHeight = 1.89;
const lampOffset = badgeBay.width / 2 + 0.261;
const projection = 0.39;
const sides = [-1, 1];
const { navy, brass, canvasTan, picketWhite, schoolBusYellow, denim, uiDark, khakiLight } = palette;

const lanternPools = sides.map(side =>
  footprint({
    position: [badgeBay.x + side * lampOffset, lampHeight, badgeBay.z + projection],
    type: 'point',
    color: side < 0 ? 'light_siren_blue' : 'light_siren_red',
    intensity: 16,
    range: 5.7,
    direction: [0, -1, 0],
    flicker: 'none',
  }),
);

// Cool canopy at dispatch, street lantern on the boulevard and shop windows.
const streetLamps = [
  [-134, -2.7, 'light_neon_blue', 16],
  [-97, 3.2, 'light_sodium', 8],
  [-15, -21.4, 'light_fluorescent', 5],
] as const;
export const precinctPools = [
  ...lanternPools,
  ...streetLamps.map(([x, z, color, intensity]) =>
    footprint({
      position: [x, lampHeight, z],
      type: 'point',
      color,
      intensity,
      range: 6.5,
      direction: [0, -1, 0],
      flicker: 'none',
    }),
  ),
];

function lantern(s: Sculpt, x: number) {
  const foot = lampHeight - 0.23;
  s.rod(navy, [x, foot, 0.1], [x, foot, projection], 0.067);
  s.rod(brass, [x, foot, projection], [x, foot + 0.08, projection], 0.077, 0.163);
  s.rod(picketWhite, [x, foot + 0.08, projection], [x, foot + 0.41, projection], 0.14, 0.178);
  for (const side of sides) {
    s.rod(navy, [x + 0.086 * side, foot, projection + 0.11], [x + 0.114 * side, foot + 0.42, projection + 0.132], 0.016);
  }
  s.rod(navy, [x, foot + 0.406, projection], [x, foot + 0.55, projection], 0.23, 0.049);
  s.rod(brass, [x, foot + 0.54, projection], [x, foot + 0.62, projection], 0.046, 0.028);
}

/** Fluted limestone jambs, enamel fascia and a projecting standing-seam cap. */
export function civicFront(low: boolean) {
  const s = new Sculpt(low ? 6 : 10);
  const { width, height, centre, relief } = badgeBay;
  s.box(uiDark, [0, centre, 0], [width + 0.16, height + 0.17, relief * 2 - 0.014], 0.041);
  const brow = 2.45;
  for (const side of sides) {
    const x = side * lampOffset;
    s.box(brass, [0, centre + side * (height / 2 + 0.033), relief], [width + 0.12, 0.061, 0.055], 0.013);
    s.box(khakiLight, [x, brow / 2, 0.02], [0.37, brow, 0.255], 0.045);
    for (const shift of [-0.12, 0, 0.12]) s.rod(canvasTan, [x + shift, 0.34, 0.15], [x + shift, brow, 0.15], 0.053);
    for (const y of [0.255, brow - 0.111]) s.box(canvasTan, [x, y, 0.076], [0.49, 0.246, 0.367], 0.038);
    lantern(s, x);
    s.rod(brass, [x, 2.27, 0.15], [x, brow + 0.11, 0.88], 0.043);
  }
  s.box(navy, [0, brow + 0.19, 0.453], [4.76, 0.161, 1.04], 0.044);
  s.box(denim, [0, brow + 0.289, 0.434], [4.65, 0.068, 1.009], 0.032);
  const ribs = 10;
  for (let i = 0; i <= ribs; i++) {
    const x = (i / ribs - 0.5) * 4.52;
    s.box(navy, [x, brow + 0.331, 0.453], [0.036, 0.043, 0.994]);
  }
  s.box(schoolBusYellow, [0, brow + 0.169, 0.976], [4.69, 0.046, 0.026]);
  return s;
}
