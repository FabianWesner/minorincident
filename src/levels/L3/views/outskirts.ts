import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';

/** Freight hardstand, its rails, the bus platform and the station interior
 * sit on authored ground skins. Keep the low planting off just those pads. */
export function occupiedGround(x: number, z: number) {
  if (x < -122) return x > -161 && Math.abs(z) < 23;
  if (x < 128) return false;
  return (
    Math.abs(z) < 11 ||
    (z > 11 && z < 19 && x > 159 && x < 191) ||
    (z < -11 && z > -26 && x > 176 && x < 213) ||
    (x > 212 && Math.abs(z) < 15)
  );
}

/** Twin tracks with a ragged exposed earth edge and interrupted tyre lugs.
 * The atlas clips at both ends so consecutive lengths can overlap. */
export function ruts(c: CanvasRenderingContext2D) {
  const rand = new Rng(13, 'field-ruts');
  for (const x of [59, 197]) {
    for (let i = 0; i < 980; i++) {
      const a = rand.next() * Math.PI * 2,
        spread = rand.next() ** 2;
      const y = rand.next() * 256;
      c.fillStyle = (i % 2 === 0 ? palette.woodWarm : palette.khaki) + '29';
      c.beginPath();
      c.ellipse(
        x + Math.sin(a) * spread * 48 + Math.sin(y * 0.026) * 3,
        y,
        2 + rand.next() * 8,
        3 + rand.next() * 12,
        0.14,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
    for (let i = 0; i < 50; i++) {
      const y = i * 5.2;
      c.fillStyle = palette.leatherShadow + '59';
      for (const side of [-1, 1]) {
        c.save();
        c.translate(x + Math.sin(y * 0.026) * 3 + side * 7.7, y);
        c.rotate(side * 0.101);
        c.fillRect(-6, -1, 12, 1.8);
        c.restore();
      }
    }
  }
}
