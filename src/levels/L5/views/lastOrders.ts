import { Color, Vector3 } from 'three/webgpu';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { box, sea, bone } from '../../../render/district/signCanvas';
import type { Lighting } from '../../../render/Lighting';
import { footprint } from '../../../render/LightField';

const { brass, canvasTan, redDark, leatherEdge, woodWarm, navySeam, silver, denim, backpackTeal } = palette;
const ends = [-1, 1];

// The last order chalked onto the shutter before the shop was abandoned.
export const bakery = { x: -63.08, edge: -44.98, width: 3.48, height: 1.14, centre: 1.71 };
export function chalk(c: CanvasRenderingContext2D) {
  box(c, 0, 0, 696, 228, sea);
  c.fillStyle = bone;
  c.font = '900 118px Arial';
  c.fillText('SOLD OUT', 348, 87);
  c.font = 'bold 46px Arial';
  c.fillText('F A I R H A V E N', 348, 181);
  c.strokeStyle = bone;
  c.lineWidth = 6;
  c.strokeRect(9, 9, 678, 210);
  c.fillStyle = sea;
  for (let i = 0; i < 80; i++) c.fillRect((i * 163) % 691, (i * 31) % 226, 2 + (i % 19), 2);
}

export function boardedCounter() {
  const s = new Sculpt(6);
  const { centre, width, height } = bakery;
  s.box(leatherEdge, [0, centre, -0.07], [width + 0.13, height + 0.14, 0.13]);
  for (const k of ends) {
    const x = k * 1.46;
    s.rod(navySeam, [x, 2.23, -0.07], [x, 3.14, -1.121], 0.045);
    s.rod(brass, [x, 2.24, -0.12], [x, 2.24, 0.024], 0.053);
    for (let i = 0; i < 3; i++) {
      const along = k * (2.68 + i * 0.64);
      s.rod(i === 1 ? leatherEdge : woodWarm, [along, 0.095, -0.28], [along + k * 0.72, 2.54 - i * 0.23, -1.16], 0.122, 0.093, 4);
    }
  }
  return s;
}

// Spill out of the relief coach. Cases sit on the road against the wheel well.
export function lostProperty(s: Sculpt, x: number, y: number, z: number) {
  for (const [i, colour] of [backpackTeal, denim, redDark].entries()) {
    const dx = x + i * 0.63;
    const h = y + (i === 1 ? 0.4 : 0.27);
    s.box(colour, [dx, (h + y) / 2, z], [0.57, h - y, 0.655], 0.056);
    s.box(canvasTan, [dx, h - 0.106, z + 0.325], [0.182, 0.091, 0.012]);
    for (const k of ends) {
      const u = dx + k * 0.173;
      s.box(navySeam, [u, (h + y) / 2, z], [0.043, h - y + 0.008, 0.668]);
      s.box(silver, [u, h - 0.123, z + 0.34], [0.071, 0.06, 0.019]);
    }
    s.box(leatherEdge, [dx, h + 0.029, z], [0.236, 0.069, 0.075], 0.017);
  }
}

// The torch shines through the near side window and falls on the cases.
const busWindow = new Vector3(-45.42, 2.21, 47.96);
const direction = new Vector3(0.19, -0.53, 1).normalize();
const torch = new Color(palette.picketWhite).multiplyScalar(5);
const glint = footprint({
  type: 'point',
  color: 'light_led_white',
  intensity: 8,
  range: 5,
  flicker: 'none',
  shadow: 'none',
  position: [busWindow.x, busWindow.y, busWindow.z],
  direction: [0, -1, 0],
});
export function distressSignal(light: Lighting, tick: number) {
  const period = 90;
  if (tick % period >= period / 2) return;
  light.field.push(glint);
  light.practicalEffects.pushBeam(busWindow, direction, 4.7, 18, torch);
}

/** Inside the apothecary plinth. The full frontage dissolves when the group
 * passes its west wall, but the pavement must still end at a building. */
export function dispensary() {
  const s = new Sculpt(6);
  const { tealDark, picketWhite, asphalt, silver } = palette;
  s.box(asphalt, [0, 0.086, 0], [6.02, 0.17, 4.8]);
  for (let x = 0; x < 10; x++)
    for (let z = 0; z < 8; z++) {
      const border = x === 0 || z === 0 || x === 9 || z === 7;
      const tile = border ? tealDark : (x + z) % 2 ? silver : picketWhite;
      s.box(tile, [0.6 * (x - 4.5), 0.18, 0.6 * (z - 3.5)], [0.59, 0.04, 0.59]);
    }
  for (const side of ends) {
    s.box(tealDark, [side * 2.92, 0.28, 0], [0.18, 0.38, 4.8]);
    s.box(picketWhite, [side * 2.92, 0.49, 0], [0.22, 0.06, 4.82]);
    for (const bay of ends) {
      s.box(tealDark, [bay * 1.7, 0.28, side * 2.31], [2.44, 0.38, 0.18]);
      s.box(picketWhite, [bay * 1.7, 0.49, side * 2.31], [2.44, 0.06, 0.22]);
    }
  }
  return s;
}
