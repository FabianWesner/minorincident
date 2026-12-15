import { Sculpt } from '../../../render/props/Sculpt';
import { bone, box, disc, honey } from '../../../render/district/signCanvas';
import { l6 } from '../data';

const ink = '#142433',
  panel = '#245560',
  zinc = '#98b4ac',
  rust = '#d87239';
const modulePitch = 12,
  fullDepth = 3.85;
const joints = [-1, 1];
const sectorTints = ['#22636f', '#932d24', '#774f1b', '#2d6954'];

/** Beyond each opening a deep cable trench returns to the next rib.
 * The five pump-room mouths stay clear across adjacent twelve-metre modules. */
export function recesses(x: number, passages: ReadonlyArray<number>, low: boolean) {
  const s = new Sculpt();
  for (const k of joints) {
    const half = modulePitch / 2;
    const min = passages.includes((x - half) * k) ? -3.68 : -half;
    const max = passages.includes((x + half) * k) ? 3.68 : half;
    const width = max - min,
      centre = (min + max) / 2;
    s.box(ink, [centre, 2.139, k * fullDepth], [width, 3.54, 0.18]);
    s.box(panel, [centre, 1.959, k * 3.727], [width, 1.997, 0.113]);
    s.box(zinc, [centre, 0.71, k * 3.552], [width, 0.222, 0.41]);
    for (const height of [1.32, 1.55, 2.622]) {
      s.rod(height === 1.55 ? rust : ink, [min, height, k * 3.584], [max, height, k * 3.584], 0.088);
    }
    // Pump bays carry a single controller. Feeder bays have two flanking cabinets.
    const feeder = (x / modulePitch + k) % 3 === 0;
    for (const local of feeder ? [-3.08, 3.08] : [0]) {
      s.box(ink, [local, 2.006, k * 3.616], [0.819, 1.009, 0.12], 0.049);
      s.box(zinc, [local, 2.177, k * 3.543], [0.658, 0.768, 0.109], 0.039);
      if (!low) for (let j = 0; j < 4; j++) s.box(panel, [local, 2.105 + j * 0.079, k * 3.483], [0.43, 0.047, 0.05]);
      s.box(rust, [local, 1.962, k * 3.479], [0.328, 0.132, 0.069]);
    }
  }
  return s;
}

export function milepost(c: CanvasRenderingContext2D, x: number) {
  const sector = l6.gates.filter(g => x >= g).length;
  box(c, 0, 0, 384, 262, ink);
  box(c, 5, 5, 374, 252, zinc, 15);
  box(c, 11, 11, 362, 240, ink, 10);
  box(c, 15, 15, 354, 86, sectorTints[sector], 8);
  c.font = '900 48px Arial';
  c.fillStyle = bone;
  c.fillText('NORTHGATE', 192, 60);
  disc(c, 81, 176, 49, honey);
  c.font = '900 71px Arial';
  c.fillStyle = ink;
  c.fillText('N', 82, 180);
  c.font = '900 51px Arial';
  c.fillStyle = bone;
  c.fillText(246 - x + ' m  ➜', 249, 179, 211);
}

export function hatchFrame() {
  const s = new Sculpt();
  s.box(ink, [0, 1.217, -0.037], [1.566, 1.974, 0.094], 0.036);
  for (const k of joints) {
    s.box(zinc, [k * 0.761, 1.289, 0.008], [0.129, 2.053, 0.145], 0.036);
    s.box(panel, [k * 0.757, 0.488, 0.07], [0.194, 0.47, 0.165], 0.026);
    for (const y of [0.89, 1.658, 2.069]) s.box(rust, [k * 0.759, y, 0.109], [0.155, 0.172, 0.143], 0.02);
  }
  s.box(ink, [0, 2.301, 0.014], [1.856, 0.276, 0.263], 0.065);
  for (let i = 0; i < 8; i++) s.box(honey, [i * 0.228 - 0.8, 2.305, 0.147], [0.119, 0.165, 0.027]);
  return s.geometry();
}

/** Pivot at the sill. The sim owns the warning, failure and latch times. */
export function vent() {
  const s = new Sculpt();
  for (const side of joints) s.box(panel, [side * 0.622, 1.213, 0.109], [0.112, 1.83, 0.133], 0.016);
  for (let i = 0; i < 8; i++) {
    const y = 0.462 + i * 0.215;
    s.box(panel, [0, y, 0.102], [1.204, 0.168, 0.085]);
    s.box(zinc, [0, y + 0.061, 0.164], [1.209, 0.067, 0.117], 0.017);
  }
  s.box(rust, [0, 1.315, 0.17], [0.435, 0.415, 0.098], 0.044);
  for (const k of joints) s.box(ink, [k * 0.083, 1.323, 0.224], [0.068, 0.217, 0.022]);
  return s.geometry();
}
