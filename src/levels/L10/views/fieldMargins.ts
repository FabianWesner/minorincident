import { palette } from '../../../data/palette';
import type { Rng } from '../../../core/Rng';

type Brush = CanvasRenderingContext2D;
export const fieldRepeatM = 36;
const tileCm = fieldRepeatM * 100;
const fullTurn = Math.PI * 2;

/** One tile straddles the boundary. The first metre of both paintings is
 * aligned with the same world coordinate, including on the shorter plots. */
export function blendMargin(c: Brush, left: HTMLCanvasElement, right: HTMLCanvasElement, leftLengthM: number) {
  const size = c.canvas.width;
  function repeat(image: HTMLCanvasElement, offset: number) {
    c.save();
    c.translate(-offset, 0);
    c.fillStyle = c.createPattern(image, 'repeat')!;
    c.fillRect(offset, 0, size, size);
    c.restore();
  }
  repeat(left, size * ((leftLengthM / fieldRepeatM - 0.5) % 1));
  c.globalCompositeOperation = 'destination-in';
  for (let row = 0; row < size; row++) {
    const t = (row / size) * fullTurn;
    const edge = size * (0.5 + 0.11 * Math.sin(t) + 0.035 * Math.sin(4 * t) + 0.011 * Math.cos(13 * t));
    const radius = size * 0.17;
    const fade = c.createLinearGradient(edge - radius, 0, edge + radius, 0);
    fade.addColorStop(0, palette.navy);
    fade.addColorStop(1, palette.navy + '00');
    c.save();
    c.beginPath();
    c.rect(0, row, size, 1);
    c.clip();
    c.fillStyle = fade;
    c.fillRect(0, row, size, 1);
    c.restore();
  }
  c.globalCompositeOperation = 'destination-over';
  repeat(right, size / 2);
}

/** Pairs of pressed wheel tracks. The same tangent at either end hides the repeat. */
export function wheelRuts(c: Brush, rng: Rng, mud: string) {
  const treadPitchCm = 25,
    halfAxleCm = 92;
  const centre = (x: number) => tileCm * 0.46 + 247 * Math.cos((fullTurn * x) / tileCm);
  for (const side of [-1, 1]) {
    const z = (x: number) => centre(x) + side * halfAxleCm;
    c.beginPath();
    c.moveTo(0, z(0));
    for (let x = treadPitchCm; x <= tileCm; x += treadPitchCm) c.lineTo(x, z(x));
    for (const [width, tint] of [
      [88, mud + '3c'],
      [60, mud + '75'],
      [34, palette.pantsLight + '57'],
    ] as const) {
      c.lineWidth = width;
      c.strokeStyle = tint;
      c.stroke();
    }
    for (let x = treadPitchCm / 2; x < tileCm; x += treadPitchCm) {
      if (rng.next() < 0.09) continue;
      c.save();
      c.translate(x, z(x));
      c.rotate(Math.atan((z(x + 1) - z(x - 1)) / 2));
      for (const sign of [-1, 1]) {
        c.save();
        c.scale(1, sign);
        c.rotate(0.35);
        c.fillStyle = mud + 'ab';
        c.fillRect(-3, 1, 7, 23);
        c.fillStyle = palette.khakiLight + '72';
        c.fillRect(4, 1, 4, 22);
        c.restore();
      }
      c.restore();
    }
  }
}

export function leafLitter(c: Brush, rng: Rng) {
  const bankCm = 190;
  for (let i = 0; i < 65; i++) {
    const x = bankCm + rng.next() * (tileCm - 2 * bankCm);
    const y = bankCm + rng.next() * (tileCm - 2 * bankCm);
    for (let j = 0; j < 21; j++) {
      const t = rng.next() * fullTurn,
        r = rng.next() * (bankCm - 20);
      c.save();
      c.translate(x + r * Math.cos(t), y + r * 0.52 * Math.sin(t));
      c.rotate(t);
      c.fillStyle = palette.oliveSeam;
      c.fillRect(-10, -3, 25, 11);
      c.fillStyle = (j % 3 ? palette.oliveLight : palette.brass) + 'bb';
      c.beginPath();
      c.ellipse(0, 0, 13, 6, 0, 0, fullTurn);
      c.fill();
      c.restore();
    }
  }
}

/** Patches of low clover and poppies between the cut stalks. Keep each
 * patch inside the tile and leave gaps across the swath. */
export function fallowFlowers(c: Brush, rng: Rng) {
  const radiusCm = 172, inset = radiusCm + 22;
  const centre = () => inset + rng.next() * (tileCm - inset * 2);
  for (let patch = 0; patch < 46; patch++) {
    const x = centre(), z = centre();
    const bloom = patch % 3 ? palette.mustardLight : palette.hairCopper;
    for (let i = 0; i < 38; i++) {
      const t = rng.next() * fullTurn, r = rng.next() * radiusCm;
      const u = x + r * Math.cos(t), v = z + r * Math.sin(t) * 0.63;
      c.fillStyle = palette.oliveSeam;
      c.beginPath();
      c.ellipse(u, v, 19, 10, t, 0, fullTurn);
      c.fill();
      c.fillStyle = i % 3 ? palette.oliveLight : bloom;
      c.beginPath();
      c.ellipse(u, v - 6, 12, 7, t, 0, fullTurn);
      c.fill();
      if (i % 3 === 0) {
        c.fillStyle = palette.bone;
        c.fillRect(u, v - 9, 6, 5);
      }
    }
  }
}
