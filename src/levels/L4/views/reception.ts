import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';

type Brush = CanvasRenderingContext2D;
const { tealDark, navySeam, brass, silver, schoolBusYellow, denim } = palette;
// Front of the stretched registration valance on the reception kit.
export const registration = { x: -23.37, z: -4.814, y: 2.607, spanM: 6.24 };

export function stations(c: Brush) {
  const { width: w, height: h } = c.canvas;
  box(c, 0, 0, w, h, sea);
  const bay = w / 3;
  for (let i = 0; i < 3; i++) {
    const x = bay * i;
    box(c, x + 6, 4, h - 8, h - 8, honey, 5);
    c.fillStyle = sea;
    c.font = '900 48px Arial';
    c.fillText('0' + (i + 1), x + h / 2 + 2, h / 2 + 2);
    c.fillStyle = bone;
    c.font = '900 46px Arial';
    c.fillText(['CHECK IN', 'RECORDS', 'FIRST AID'][i], x + bay * 0.57, h / 2 + 2);
  }
}

export const standard = { panelY: 2.96, faceZ: -0.275, width: 2.28, height: 0.623 };

/** Town flag above the quartermaster, supported at both corners of
 * the desk. The base and issue tray remain visible through the frame. */
export function supplyStandard(s: Sculpt, low: boolean) {
  const { panelY: y, faceZ: z, width, height } = standard;
  for (const side of [-1, 1]) {
    const x = 0.953 * side;
    s.rod(silver, [x, 0.816, -0.32], [x, y + 0.542, -0.32], 0.043);
    s.rod(tealDark, [x, 1.046, -0.32], [x, 1.182, -0.32], 0.058);
    s.rod(brass, [x, 1.63, -0.32], [x, 1.749, -0.32], 0.064);
    s.egg(schoolBusYellow, [x, y + 0.523, -0.32], [0.082, 0.098, 0.082]);
    s.rod(tealDark, [x, 1.52, -0.32], [x * 0.5, 2, -0.32], 0.024);
  }
  s.box(denim, [0, y, z - 0.063], [width + 0.105, height + 0.105, 0.103], 0.034);
  for (const side of [-1, 1]) s.box(brass, [0, y + side * (height / 2 + 0.033), z - 0.056], [width + 0.122, 0.046, 0.139], 0.018);
  if (!low)
    for (const side of [-1, 1]) {
      s.rod(navySeam, [side * 0.67, y + 0.388, -0.342], [side * 0.67, y + 0.464, -0.105], 0.019);
      s.box(brass, [side * 0.67, y + 0.463, -0.092], [0.244, 0.061, 0.118], 0.017);
      s.box(palette.windowGlow, [side * 0.67, y + 0.436, -0.092], [0.218, 0.041, 0.107]);
    }
}

export function cityFlag(c: Brush) {
  const w = c.canvas.width,
    h = c.canvas.height;
  box(c, 0, 0, w, h, denim);
  box(c, 0, h * 0.72, w, h * 0.28, tealDark);
  disc(c, h * 0.5, h * 0.47, h * 0.377, honey);
  disc(c, h * 0.5, h * 0.47, h * 0.337, tealDark);
  // A lighthouse between the harbour waves.
  const x = h * 0.5;
  box(c, x - 13, h * 0.36, 26, h * 0.29, bone);
  box(c, x - 22, h * 0.32, 44, h * 0.091, bone);
  box(c, x - 6, h * 0.237, 12, h * 0.087, honey);
  for (let j = 0; j < 2; j++) box(c, x - 44 + 12 * j, h * 0.658 + j * 13, 88 - j * 24, 7, bone, 3);
  c.fillStyle = bone;
  c.font = '900 80px Arial';
  c.fillText('FAIRHAVEN', w * 0.626, h * 0.39);
  c.font = 'bold 34px Arial';
  c.fillStyle = honey;
  c.fillText('R E L I E F   S T A T I O N', w * 0.626, h * 0.854);
}
