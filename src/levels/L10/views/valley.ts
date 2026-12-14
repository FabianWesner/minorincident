import { Rng } from '../../../core/Rng';
import { palette as ink } from '../../../data/palette';
import { paint, disc } from '../../../render/district/signCanvas';
import type { Point } from '../../../content/districts/types';
import { cure } from '../district';

type Brush = CanvasRenderingContext2D;
const centreX = (cure.bounds[0][0] + cure.bounds[1][0]) / 2;
const mapPx = 3072;
export const valley = { centreX, extentM: 9600 };
const crops = [ink.khakiLight, ink.gloveKhaki, ink.apronSage, ink.oliveLight, ink.khaki, ink.apronOlive];
const parcelM = 156;
const riverX = (z: number) => 220 - 320 * Math.abs(Math.sin(z / 670)) + 80 * Math.sin(z / 211);

function farms(c: Brush, rng: Rng) {
  const size = valley.extentM;
  c.fillStyle = ink.oliveSeam;
  c.fillRect(centreX - size / 2, -size / 2, size, size);
  for (let z = -size / 2; z < size / 2; z += parcelM) {
    for (let x = centreX - size / 2; x < centreX + size / 2; ) {
      const strip = parcelM * (0.6 + rng.next());
      c.fillStyle = crops[Math.floor(rng.next() * crops.length)];
      c.fillRect(x, z, strip - 3, parcelM - 3);
      c.fillStyle = ink.bandage + '22';
      const ploughM = 13;
      for (let j = 0; j < parcelM - 4; j += ploughM) c.fillRect(x, z + j, strip - 3, 5);
      x += strip;
    }
  }
}

function river(c: Brush) {
  const halfM = valley.extentM / 2;
  c.beginPath();
  for (let z = -halfM; z <= halfM; z += 20) c.lineTo(riverX(z), z);
  for (const [color, width] of [
    [ink.tealDark, 360],
    [ink.apronSage, 315],
    [ink.canvasTan, 257],
    [ink.poloLight, 240],
    [ink.polo, 180],
  ] as const) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
}

function woodland(c: Brush, rng: Rng) {
  const halfM = valley.extentM / 2;
  for (let i = 0; i < 1900; i++) {
    const x = centreX + (rng.next() * 2 - 1) * halfM,
      z = (rng.next() * 2 - 1) * halfM;
    if (Math.abs(x - centreX) < 2100 && Math.abs(z) < 470) continue;
    const spreadM = 50 + rng.next() * 220;
    const canopy = rng.next() < 0.5 ? ink.apronSage : ink.oliveLight;
    for (let k = 0; k < 34; k++) {
      const u = x + (rng.next() - 0.5) * spreadM * 2,
        v = z + (rng.next() - 0.5) * spreadM;
      const r = 11 + rng.next() * 37;
      disc(c, u - 18, v + 14, r, ink.denim + '6e');
      disc(c, u, v, r, ink.tealDark);
      disc(c, u + 7, v - 10, r * 0.85, canopy);
      for (let j = 0; j < 5; j++) {
        const turn = 2.4 * j;
        disc(
          c,
          u + 7 + Math.sin(turn) * r * 0.52,
          v - 9 + Math.cos(turn) * r * 0.48,
          r * (0.36 + j * 0.02),
          (j < 2 ? ink.apronSage : ink.foliageLight) + '89',
        );
      }
    }
  }
}

function trace(c: Brush, points: readonly Point[], width: number, ink: string) {
  c.beginPath();
  for (const [x, z] of points) c.lineTo(x, z);
  c.lineWidth = width;
  c.strokeStyle = ink;
  c.stroke();
}

/** The journey remains traceable from high above. Use the same road graph
 * for the bright inlay, its dark verge and the chain of glowing markers. */
export function aerialMap(roads: readonly { points: Point[] }[]) {
  return paint(mapPx, mapPx, c => {
    const rng = new Rng(874, 'sunrise');
    const size = valley.extentM;
    c.scale(mapPx / size, mapPx / size);
    c.translate(size / 2 - centreX, size / 2);
    farms(c, rng);
    woodland(c, rng);
    river(c);
    c.lineCap = c.lineJoin = 'round';
    const pad = cure.anchors['cure-console'];
    disc(c, ...pad, 142, ink.navySeam);
    disc(c, ...pad, 116, ink.plaidBlue);
    const approach = roads.flatMap(r => r.points).reduce((a, b) => (a[0] > b[0] ? a : b));
    const links: Point[][] = [[[riverX(0) - 600, 0], cure.start], ...roads.map(r => r.points), [approach, pad]];
    for (const [color, width] of [
      [ink.leatherEdge, 27],
      [ink.silver, 18],
      [ink.shirt, 9],
    ] as const)
      for (const path of links) trace(c, path, width, color);
    for (const {
      points: [a, b],
    } of roads) {
      const repeat = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 56);
      for (let j = 0; j < repeat; j++) {
        const x = a[0] + ((b[0] - a[0]) * j) / repeat,
          z = a[1] + ((b[1] - a[1]) * j) / repeat;
        disc(c, x, z, 19, ink.windowGlow + '93');
        disc(c, x, z, 7, ink.picketWhite);
      }
    }
    const haze = c.createLinearGradient(0, -size / 2, 0, size / 2);
    haze.addColorStop(0, ink.bandage);
    haze.addColorStop(0.35, ink.windowGlow + '2c');
    haze.addColorStop(0.5, ink.lavender + '12');
    haze.addColorStop(0.72, ink.denim + '56');
    haze.addColorStop(1, ink.lavender);
    c.fillStyle = haze;
    c.fillRect(centreX - size / 2, -size / 2, size, size);
  });
}
