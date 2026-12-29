import { Rng } from '../../../core/Rng';
import type { Point, Sculpt } from '../../../render/props/Sculpt';

const brass = '#eeb466',
  pine = '#114454',
  ivory = '#fff3ce',
  coral = '#fc7255';
type Brush = CanvasRenderingContext2D;

export const pickupFace: Point = [-1.259, 1.83, 1.927];

export function officeTrim(s: Sculpt, compact: boolean) {
  // The old extruded letters sit on a vertical plane in front of the
  // sloping board, up to 2.514 m. Seat the new face inside a wood rebate.
  s.box('#875033', [-0.7, 0.95, 2.458], [0.886, 1.21, 0.145]);
  s.box('#d29258', [-0.7, 0.95, 2.531], [0.841, 1.184, 0.014]);
  // Hang the plaque behind the valance, ahead of the window stile and
  // outside the swing of the door. The chalkboard stands below it.
  const [u, v, w] = pickupFace;
  s.box(pine, [u, v, w - 0.049], [1.158, 0.394, 0.066], 0.032);
  s.box(brass, [u, v, w - 0.014], [1.123, 0.353, 0.023], 0.011);
  for (const x of [u - 0.356, u + 0.356]) {
    s.rod(brass, [x, v + 0.18, w - 0.06], [x, 2.384, w - 0.06], 0.014, 0.011, 5);
    s.rod(brass, [x, 2.303, w - 0.06], [x, 2.303, 1.316], 0.021, 0.021, 6);
    s.egg(brass, [x, 2.303, w - 0.06], [0.033, 0.033, 0.033], 6);
  }
  // Brass eyebrows and post horn colors on the building's red letter box.
  s.box('#973a2b', [1.94, 1.724, 1.79], [0.408, 0.045, 0.099], 0.018);
  s.box(brass, [1.94, 1.734, 1.839], [0.399, 0.016, 0.013], 0.005);
  s.box(brass, [1.94, 1.231, 1.758], [0.424, 0.023, 0.019], 0.006);
  s.rod(brass, [1.94, 1.31, 1.78], [1.94, 1.31, 1.809], 0.043, 0.04, 8);
  s.box(pine, [1.94, 1.31, 1.811], [0.013, 0.039, 0.008]);
  for (const k of [-1, 1]) {
    s.box(brass, [1.94 + k * 0.202, 1.45, 1.753], [0.018, 0.43, 0.017]);
    s.box(brass, [-0.7 + k * 0.416, 1.489, 2.524], [0.049, 0.1, 0.047], compact ? 0 : 0.01);
    s.egg(ivory, [-0.7 + k * 0.416, 1.484, 2.55], [0.017, 0.017, 0.009], 6);
    // Air mail tape and the signed manifests on the two cartons.
    for (const [x, y, z, w, h, d] of [
      [-1.87, 0.59, 2.12, 0.5, 0.43, 0.48],
      [-1.84, 0.97, 2.08, 0.39, 0.32, 0.39],
    ]) {
      const offset = x + k * w * 0.357;
      s.box(pine, [offset, y, z + d * 0.5 + 0.006], [0.029, h, 0.012]);
      s.box(pine, [offset, y + h * 0.5 + 0.007, z], [0.029, 0.012, d + 0.022]);
      if (compact) continue;
      for (let j = 0; j < 7; j++) {
        s.box(j % 2 ? ivory : coral, [offset, y - h * 0.408 + j * h * 0.136, z + d * 0.5 + 0.013], [0.024, h * 0.088, 0.005]);
      }
    }
  }
  if (compact) return;
  for (const [x, y, z] of [
    [-1.97, 0.633, 2.384],
    [-1.928, 0.993, 2.302],
  ]) {
    s.box(ivory, [x, y, z], [0.134, 0.099, 0.008]);
    s.box(coral, [x + 0.038, y + 0.023, z + 0.006], [0.038, 0.033, 0.006]);
    for (let i = 0; i < 3; i++) s.box(pine, [x - 0.017, y - 0.024 + i * 0.017, z + 0.008], [0.074 - i * 0.012, 0.006, 0.007]);
  }
}

function line(c: Brush, color: string, width: number, ...points: number[]) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

export function pickup(c: Brush) {
  c.fillStyle = pine;
  c.fillRect(0, 0, 800, 230);
  c.fillStyle = ivory;
  c.font = '900 151px Arial, sans-serif';
  c.fillText('PICK UP', 400, 121, 628);
  for (const x of [40, 760]) {
    c.fillStyle = brass;
    c.beginPath();
    c.arc(x, 115, 13, 0, Math.PI * 2);
    c.fill();
    line(c, pine, 4, x - 5, 119, x + 5, 111);
  }
}

export function daily(c: Brush) {
  const bg = c.createLinearGradient(0, 0, 421, 910);
  bg.addColorStop(0, '#1b4543');
  bg.addColorStop(0.7, '#102e33');
  bg.addColorStop(1, '#194346');
  c.fillStyle = bg;
  c.fillRect(0, 0, 640, 960);
  c.lineCap = c.lineJoin = 'round';
  c.lineWidth = 6;
  c.strokeStyle = '#e3edc7';
  c.beginPath();
  c.roundRect(24, 22, 592, 916, 35);
  c.stroke();
  const gold = '#ffd063',
    mint = '#92e5bf';
  c.font = '900 111px Arial, sans-serif';
  c.fillStyle = gold;
  c.fillText('SAME DAY', 320, 158, 538);
  c.save();
  c.translate(320, 304);
  c.rotate(-0.109);
  c.font = 'italic bold 163px Georgia, serif';
  c.fillStyle = ivory;
  c.fillText('Delivery', 0, 0, 534);
  line(c, coral, 11, -192, 112, -36, 93, 136, 92, 245, 101);
  c.restore();
  // A chalk drawing of the front-loading cargo bike on the pavement.
  const wheel = (x: number, y: number, r: number) => {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      line(c, '#90ad96', 4, x, y, x + r * Math.cos(a), y + r * Math.sin(a));
    }
    for (const radius of [r, 11]) {
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.strokeStyle = ivory;
      c.lineWidth = 12;
      c.stroke();
    }
  };
  wheel(171, 665, 86);
  wheel(492, 682, 66);
  line(c, mint, 15, 171, 665, 266, 665, 220, 532, 171, 665, 305, 570, 266, 665, 439, 665, 492, 682, 462, 608);
  line(c, mint, 12, 321, 668, 285, 482, 319, 475);
  line(c, gold, 20, 186, 532, 248, 528);
  c.fillStyle = gold;
  c.fillRect(343, 525, 109, 91);
  line(c, '#ad7740', 16, 398, 526, 398, 610);
  line(c, coral, 10, 330, 614, 468, 614, 449, 655, 349, 655, 330, 614);
  for (let i = 0; i < 3; i++) line(c, ivory, 7, 92 + i * 31, 481 + i * 33, 167, 481 + i * 33);
  for (let k = 0; k < 3; k++) line(c, gold, 8, 479 + k * 25, 527 + k * 11, 494 + k * 27, 477 + k * 19);
  c.fillStyle = mint;
  c.font = 'bold 61px Georgia, serif';
  c.fillText('Sunset Grove', 320, 849, 504);
  const rng = new Rng(84, 'chalk');
  for (let i = 0; i < 14000; i++) {
    c.fillStyle = i % 3 ? '#143b4147' : '#ffe6c632';
    c.fillRect(rng.next() * 640, rng.next() * 960, 1 + rng.next() * 5, 2);
  }
}
