import { Sculpt } from '../../../render/props/Sculpt';
import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';

type Brush = CanvasRenderingContext2D;
const tyre = '#17202c',
  steel = '#8ea4a3',
  enamel = '#e37b32';
const carSpan = 12.8,
  carPitch = 13.23,
  side = 1.49;
export const sidingZ = 20.74;
export const carriageCentres = [-1.5, -0.5, 0.5, 1.5].map(i => i * carPitch - 1.6);
const doors = [-4.02, 4.02],
  wheels = [-5.24, -3.88, 3.88, 5.24];
const twin = [-1, 1];

/** One out-of-service four-car train. The far siding starts beyond the live north walk.
 * The windows sit inside the rubber seals, behind the door panels and rain gutters. */
export function siding(low: boolean) {
  const s = new Sculpt();
  s.box(tyre, [0, 0.02, 0], [60, 0.48, 4.22]);
  s.box(steel, [0, 0.32, -0.87], [60, 0.13, 0.14]);
  s.box(tyre, [0, 2.52, 2.68], [60, 5.34, 0.4]);
  for (const k of twin) {
    s.box(tyre, [k * 29.774, 2.46, 0.21], [0.44, 5.6, 5.167]);
    for (const h of [1.525, 2.087, 3.143]) s.box(sea, [k * 29.45, h, 0.19], [0.272, 0.227, 5.09]);
  }
  for (const x of carriageCentres) carriage(s, x, low);
  return s;
}

function carriage(s: Sculpt, x: number, low: boolean) {
  s.box(tyre, [x, 0.933, 0], [carSpan - 0.56, 0.629, 2.42], 0.105);
  s.box(steel, [x, 0.895, 0], [carPitch, 0.24, 0.31]);
  for (const axle of wheels) {
    for (const [z, r, t] of [
      [-0.94, 0.456, tyre],
      [-1.064, 0.291, steel],
      [-1.114, 0.177, tyre],
    ] as const)
      s.rod(t, [x + axle, 0.78, z], [x + axle, 0.78, z - 0.133], r, r, low ? 10 : 16);
  }
  s.box(sea, [x, 1.692, 0], [carSpan, 1.101, side * 2], 0.197);
  s.box(bone, [x, 3.146, 0], [carSpan, 2.159, side * 2], 0.229);
  s.box(enamel, [x, 4.045, 0], [carSpan + 0.022, 0.406, 3], 0.127);
  s.box(steel, [x, 4.318, 0], [carSpan - 0.298, 0.309, 2.558], 0.151);
  for (const offset of [-3.61, 2.79]) {
    s.box(tyre, [x + offset, 4.584, 0], [2.65, 0.285, 1.758], 0.087);
    for (let i = 0; i < 8; i++) s.box(steel, [x + offset + i * 0.297 - 1.024, 4.721, 0], [0.15, 0.064, 1.671]);
  }
  for (const [y, h, tone] of [
    [1.347, 0.092, steel],
    [1.887, 0.04, bone],
    [2.044, 0.155, honey],
    [3.854, 0.068, tyre],
  ] as const)
    s.box(tone, [x, y, -side], [carSpan - 0.326, h, 0.069]);
  for (const centre of doors) {
    const u = x + centre;
    s.box(tyre, [u, 2.525, -side], [1.986, 2.62, 0.092], 0.041);
    s.box(steel, [u, 1.207, -side], [2.051, 0.095, 0.343], 0.031);
    for (const i of twin) {
      const leaf = u + i * 0.471;
      s.box(enamel, [leaf, 2.536, -side - 0.058], [0.908, 2.531, 0.079], 0.039);
      s.box(tyre, [leaf, 3.029, -side - 0.107], [0.681, 1.176, 0.059], 0.029);
      s.box('#345567', [leaf, 3.026, -side - 0.137], [0.578, 1.062, 0.019]);
      s.box(honey, [leaf, 2.058, -side - 0.107], [0.863, 0.168, 0.026]);
      s.box(steel, [leaf - i * 0.321, 2.201, -side - 0.143], [0.055, 0.292, 0.057]);
      if (!low) for (let j = 0; j < 4; j++) s.box('#95482f', [leaf, 1.457 + j * 0.098, -side - 0.108], [0.55, 0.041, 0.016]);
    }
  }
  s.box(tyre, [x, 2.976, -side], [5.522, 1.396, 0.142], 0.069);
  for (const i of twin) {
    const end = x + i * 5.695;
    s.box(tyre, [end, 2.976, -side], [0.964, 1.4, 0.136], 0.067);
    s.box('#365161', [end, 2.976, -side - 0.064], [0.811, 1.24, 0.036]);
    s.box(tyre, [x + i * 6.367, 3.053, 0], [0.121, 1.204, 2.54], 0.058);
    s.box('#325463', [x + i * 6.432, 3.053, 0], [0.064, 1.046, 2.398], 0.028);
    for (const k of twin) {
      s.rod(tyre, [x + i * 6.2, 1.803, k * 0.96], [x + i * 6.471, 1.803, k * 0.96], 0.18);
      s.rod(honey, [x + i * 6.457, 1.803, k * 0.96], [x + i * 6.485, 1.803, k * 0.96], 0.132);
    }
  }
  for (const i of [-1, 0, 1]) s.box(steel, [x + i * 1.349, 2.947, -side - 0.123], [0.073, 1.341, 0.106]);
}

/** A strip of sleeping seats behind four panes of wired safety glass. */
export function saloon(c: Brush, lit: boolean) {
  const sky = c.createLinearGradient(0, 0, 0, 220);
  sky.addColorStop(0, lit ? '#efa55b' : '#648189');
  sky.addColorStop(0.21, lit ? '#fff3c1' : '#4b696d');
  sky.addColorStop(1, '#153641');
  c.fillStyle = sky;
  c.fillRect(0, 0, 960, 220);
  for (let i = 0; i < 4; i++) {
    const u = 240 * i;
    box(c, u + 9, 43, 222, 107, '#213d47', 12);
    box(c, u + 37, 149, 150, 62, '#d08756', 19);
    for (const dx of [56, 129]) box(c, u + dx, 166, 63, 63, sea, 12);
    box(c, u + 83, 0, 4, 43, bone);
    box(c, u + 68, 39, 34, 25, honey, 10);
    box(c, u + 73, 43, 24, 16, sea, 7);
    box(c, u + 159, 0, 5, 220, honey);
    box(c, u + 161, 0, 3, 202, bone);
  }
  c.transform(1, 0, -0.52, 1, 0, 0);
  for (const x of [133, 166, 382, 712, 748, 970]) box(c, x, 0, x % 2 ? 17 : 31, 220, '#bae7ed25');
}

export function marker(c: Brush) {
  box(c, 0, 0, 560, 104, tyre);
  disc(c, 61, 52, 43, honey);
  c.font = '900 62px Arial';
  c.fillStyle = tyre;
  c.fillText('N', 61, 55);
  c.fillStyle = bone;
  c.fillText('NORTHGATE', 328, 56);
}
