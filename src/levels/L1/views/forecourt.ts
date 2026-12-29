import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { bone, box, honey, sea, sunrise } from '../../../render/district/signCanvas';

type Brush = CanvasRenderingContext2D;
const blue = palette.blueTrim,
  red = palette.survivorRed,
  chrome = palette.silver;

// Back of the pylon faces the chase on Elm. Match the three readouts on
// the pump side, including the inset gaps between the enamel surrounds.
export function fuelPrices(c: Brush) {
  box(c, 0, 0, 480, 822, blue);
  box(c, 7, 7, 466, 808, honey, 16);
  box(c, 14, 14, 452, 794, blue, 11);
  c.save();
  c.translate(112, 27);
  sunrise(c);
  c.restore();
  c.fillStyle = bone;
  c.font = '900 62px Arial';
  c.fillText('SUNSET FUEL', 240, 323, 406);
  for (const [i, grade] of ['REG', 'PLUS', 'DIESEL'].entries()) {
    const y = 390 + i * 140;
    box(c, 21, y, 438, 116, sea, 9);
    box(c, 227, y + 8, 223, 100, palette.uiDark, 6);
    c.fillStyle = bone;
    c.font = 'bold 49px Arial';
    c.fillText(grade, 125, y + 58, 175);
    c.fillStyle = honey;
    c.font = 'bold 74px monospace';
    c.fillText(['3.49', '3.79', '3.99'][i], 338, y + 57);
  }
}

export function washPrint(c: Brush) {
  box(c, 0, 0, 512, 256, sea, 22);
  box(c, 9, 9, 494, 238, bone, 17);
  c.fillStyle = blue;
  c.font = '900 italic 106px Arial';
  c.fillText('SUNNY', 256, 78, 408);
  c.fillStyle = red;
  c.fillText('SUDS', 256, 182, 353);
}

/** A louvred service hatch and two cantilevered condenser boxes. All
 * fittings stay on the back of the shop, clear of the pumps and door. */
export function serviceWall() {
  const s = new Sculpt(8);
  s.box(blue, [0, 0.527, 0.012], [7.07, 0.486, 0.078]);
  s.box(red, [0, 0.813, 0.016], [7.07, 0.088, 0.08]);
  s.box(blue, [-1.758, 1.56, 0.065], [2.014, 2.284, 0.148], 0.037);
  for (const k of [-1, 1]) {
    const x = -1.758 + 0.459 * k;
    s.box(palette.backpackTeal, [x, 1.58, 0.138], [0.891, 2.126, 0.083]);
    for (let i = 0; i < 8; i++) s.box(palette.tealLight, [x, 1.85 + 0.09 * i, 0.184], [0.725, 0.052, 0.052]);
    s.box(chrome, [x - k * 0.308, 1.45, 0.212], [0.044, 0.312, 0.051]);
    const cx = 1.294 + 0.61 * k;
    s.box(blue, [cx, 1.64, 0.203], [1.16, 0.076, 0.417]);
    s.box(chrome, [cx, 2.151, 0.181], [1.103, 0.94, 0.34], 0.041);
    s.rod(blue, [cx, 2.151, 0.342], [cx, 2.151, 0.386], 0.357, 0.349, 16);
    for (let i = -3; i <= 3; i++) {
      s.box(chrome, [cx, 2.151 + i * 0.085, 0.39], [Math.sqrt(0.13 - (i * 0.085) ** 2) * 2, 0.019, 0.018]);
    }
    const pipeX = 1.294 + 1.316 * k;
    s.rod(blue, [pipeX, 0.285, 0.127], [pipeX, 2.273, 0.127], 0.056);
    s.rod(blue, [pipeX, 2.246, 0.127], [cx, 2.246, 0.127], 0.057);
    for (const y of [0.914, 1.662]) s.box(chrome, [pipeX, y, 0.086], [0.186, 0.062, 0.201]);
  }
  s.box(red, [-1.758, 2.834, 0.205], [2.237, 0.114, 0.477], 0.022);
  s.box(honey, [-1.758, 2.791, 0.451], [2.209, 0.032, 0.021]);
  return s;
}
