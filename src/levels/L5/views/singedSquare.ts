import { Rng } from '../../../core/Rng';
import { l5Fires } from '../data';
import { header } from '../../../render/district/plazaTiles';
import { palette } from '../../../data/palette';

/** Same stone and loading bays hours later. Radiating fractures run under
 * the raised lip of each crater. Wind drags the char out to the east. */
export function singedSquare(c: CanvasRenderingContext2D, square: (c: CanvasRenderingContext2D) => void) {
  square(c);
  c.globalAlpha = 1;
  const rng = new Rng(712, 'Fairhaven soot');
  // The relief lanes were scraped sideways by the convoy. Two pairs of
  // broad tyre tracks cut through the old chalk and out through the gate.
  c.save();
  c.translate(240, 605);
  for (const track of [0, 1]) {
    c.rotate(0.18 * track);
    for (const side of [-1, 1]) {
      for (let tread = 0; tread < 138; tread++) {
        const run = tread * 16;
        const bend = run * run * 0.00013;
        c.save();
        c.translate(-run, side * 129 + bend);
        c.rotate(-Math.atan(0.00026 * run));
        c.globalAlpha = 0.08 + rng.next() * 0.19;
        c.fillStyle = palette.uiDark;
        c.fillRect(-8, -21, 16, 42);
        for (const half of [-1, 1]) {
          c.save();
          c.rotate(half * 0.24);
          c.fillRect(-4, half * 11 - 10, 9, 20);
          c.restore();
        }
        c.restore();
      }
    }
  }
  c.restore();
  // The receiving desk and supply desk lost their enamel signs when the
  // camp fell. Keep the signs within the wash of the blast, flat underfoot.
  const panel = document.createElement('canvas');
  panel.width = 760;
  panel.height = 141;
  const enamel = panel.getContext('2d')!;
  enamel.textBaseline = 'middle';
  enamel.textAlign = 'center';
  for (const [text, x, z, w, twist] of [
    ['REGISTRATION', -1999, -880, 351, 1.26],
    ['SUPPLY', -2491, 88, 176, -0.67],
  ] as const) {
    header(enamel, text);
    c.save();
    c.translate(x, z);
    c.rotate(twist);
    c.globalAlpha = 0.78;
    c.drawImage(panel, -w / 2, -31, w, 62);
    c.fillStyle = palette.navySeam;
    for (let i = 0; i < 13; i++) c.fillRect((rng.next() - 0.5) * w, rng.next() * 48 - 24, 12 + rng.next() * 26, 3);
    c.restore();
  }
  const stain = (x: number, z: number, r: number, hot: boolean) => {
    c.save();
    c.translate(x * 100, z * 100);
    c.rotate(-0.27);
    const pool = c.createRadialGradient(0, 0, 0, r * 32, 0, r * 117);
    pool.addColorStop(0, hot ? '#311820fa' : '#311e1de0');
    pool.addColorStop(0.38, '#292127e6');
    pool.addColorStop(0.69, '#563c406b');
    pool.addColorStop(1, '#5e484300');
    c.fillStyle = pool;
    c.fillRect(-2 * r * 100, -2 * r * 100, 4 * r * 100, 4 * r * 100);
    for (let i = 0; i < 220; i++) {
      const a = i * 2.39,
        d = rng.next() * r * 115;
      c.fillStyle = hot && d < r * 57 && i % 4 === 0 ? '#ff8b38bc' : i % 3 ? '#211e2346' : '#fff1c65c';
      c.fillRect(d * Math.cos(a) * 1.25, d * Math.sin(a), rng.next() * 13 + 2, rng.next() * 5 + 2);
    }
    for (let i = 0; i < (hot ? 13 : 11); i++) {
      c.rotate(0.35 + rng.next() * 0.49);
      c.beginPath();
      c.moveTo(0, 0);
      let v = 0;
      const n = Math.floor(rng.next() * 5 + 4);
      for (let j = 1; j <= n; j++) {
        v += rng.next() * 42 - 21;
        c.lineTo(r * j * 14, v);
      }
      c.lineWidth = 2 + rng.next() * 3;
      c.strokeStyle = '#35263491';
      c.stroke();
    }
    c.restore();
  };
  for (const {
    at: [x, z],
    r,
  } of l5Fires)
    if (x > -36 && x < 2 && z > -22 && z < 35) stain(x, z, r * 3.26, true);
  for (const [x, z] of [
    [-11, -0.39],
    [-22.1, 2.3],
    [-24.5, 6.5],
    [-27, -5],
    [-8, 14.5],
  ])
    stain(x, z, 3.8, false);
}
