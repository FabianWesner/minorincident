import { Rng } from '../../../core/Rng';
import { bone, box, disc, honey } from '../../../render/district/signCanvas';
import { palette } from '../../../data/palette';

type Ink = CanvasRenderingContext2D;
const granite = ['#666071', '#8e8380', '#988b81', '#766e79', '#9d8b7b'];
const split = '#342f3d';
const pavementWidth = 38;
const pavementLength = 57.5;

/** Marble radial courses and the broken outlines of the abandoned hospital. */
export function civicSquare(c: Ink) {
  const rng = new Rng(51, 'jointed stone');
  c.scale(c.canvas.width / pavementWidth, c.canvas.height / pavementLength);
  box(c, 0, 0, pavementWidth, pavementLength, split);
  for (let i = 0; i < 38; i++)
    for (let j = 0; j < 57; j++) {
      const x = i + 0.013,
        z = j + 0.263;
      const shade = granite[Math.floor(rng.next() * granite.length)];
      box(c, x, z, 0.974, 0.975, shade, 0.043);
      box(c, x + 0.025, z, 0.897, 0.037, '#efdcca64');
      if (rng.next() < 0.16) box(c, x + 0.064, z + 0.08, 0.82, 0.8, '#5e485433', 0.14);
    }
  for (const z of [1.71, 25.24, 55.6]) box(c, 0, z, 38, 0.44, split);
  for (const x of [1, 5, 31, 36]) {
    box(c, x, 0, 0.62, pavementLength, split);
    for (let i = 1; i < 57; i++) box(c, x + 0.151, i, 0.31, 0.59, honey);
  }
  c.save();
  c.translate(19, 22);
  for (const [i, r] of [6.8, 6.6, 6.38, 4.59, 4.41, 3.8, 3.64].entries()) disc(c, 0, 0, r, i % 2 ? honey : split);
  for (let i = 0; i < 32; i++) {
    c.rotate(Math.PI / 16);
    box(c, -0.52, 4.82, 1, 1.31, i % 4 ? granite[i % 5] : honey, 0.076);
  }
  box(c, -1.7, -0.54, 3.4, 1.08, bone);
  box(c, -0.54, -1.7, 1.08, 3.4, bone);
  c.restore();
  for (const [x, z, r] of [
    [7, 9, 6],
    [4, 21, 5],
    [14, 29, 8],
    [28, 42, 12],
    [11, 47, 7],
    [34, 36, 6],
    [25, 8, 7],
  ]) {
    const burn = c.createRadialGradient(x, z, 1, x, z, r);
    burn.addColorStop(0, '#1b1423f2');
    burn.addColorStop(0.51, '#2b181fc5');
    burn.addColorStop(1, '#29192300');
    c.fillStyle = burn;
    c.fillRect(x - r, z - r, 2 * r, 2 * r);
    for (let i = 0; i < 62; i++) {
      const angle = rng.next() * 2 * Math.PI,
        d = rng.next() * r;
      box(c, x + Math.cos(angle) * d, z + Math.sin(angle) * d, 0.48 * rng.next(), 0.14, i % 7 ? split : granite[i % 5]);
    }
  }
}

/** The upper landing is walkable over the well after the breach.
 * Show that closure as bolted tread plate with a hatch down the centre. */
export function shutter(c: Ink) {
  c.scale(c.canvas.width / 11.24, c.canvas.height / 5.24);
  box(c, 0, 0, 11.24, 5.24, split);
  for (let i = 0; i < 24; i++) {
    const x = 0.47 * i;
    box(c, x, 0, 0.437, 5.24, i % 4 ? '#617182' : '#737f8a');
    box(c, x, 0, 0.056, 5.24, palette.hairSilver);
    for (const z of [0.29, 1.34, 3.9, 4.94]) disc(c, x + 0.204, z, 0.045, split);
  }
  for (const z of [0.41, 4.47]) {
    box(c, 0, z, 11.24, 0.36, split);
    for (let j = 0; j < 20; j++) {
      c.save();
      c.translate(0.54 * j, z);
      c.transform(1, 0, 0.62, 1, 0, 0);
      box(c, 0, 0, 0.234, 0.36, honey);
      c.restore();
    }
  }
  c.translate(5.5, 2.62);
  c.rotate(-Math.PI / 2);
  box(c, -1.39, -0.528, 2.78, 1.056, split, 0.108);
  c.fillStyle = bone;
  c.font = '900 .61px Arial';
  c.fillText('SEALED', 0, 0, 2.47);
}

/** The cellar is sealed during evacuation. Leave only the hatch and the
 * collection markings on the paving so the entire yard remains traversable. */
export function collectionYard(c: Ink) {
  const rng = new Rng(75, 'cellar hatch');
  c.scale(c.canvas.width / 10, c.canvas.height / 10);
  box(c, 0, 0, 10, 10, split);
  for (let row = 0; row < 20; row++)
    for (let col = 0; col < 10; col++) {
      const x = col + 0.012,
        y = row * 0.5 + 0.012;
      box(c, x, y, 0.976, 0.476, granite[Math.floor(rng.next() * granite.length)], 0.022);
      box(c, x, y, 0.95, 0.032, '#f1ce9352');
    }
  for (let i = 0; i < 190; i++) {
    const x = rng.next() * 10,
      z = rng.next() * 10;
    disc(c, x, z, 0.07 + rng.next() * 0.32, '#33272536');
  }
  for (const side of [-1, 1]) {
    const x = 5 + side * 1.14;
    box(c, x - 1.11, 3.54, 2.22, 2.92, '#302f32', 0.065);
    box(c, x - 1.03, 3.62, 2.06, 2.76, '#556763', 0.035);
    for (let i = 0; i < 10; i++) box(c, x - 0.91, 3.77 + i * 0.27, 1.82, 0.055, '#384442');
    for (const z of [3.84, 5.97]) {
      box(c, x + side * 0.86 - 0.16, z, 0.32, 0.19, '#887958');
      disc(c, x + side * 0.86, z + 0.08, 0.048, split);
    }
    box(c, x - side * 0.84 - 0.055, 4.76, 0.11, 0.48, honey);
    for (let i = 0; i < 10; i++) box(c, 2.49 + i * 0.52, 5 + side * 1.69, 0.31, 0.12, honey);
  }
  for (let i = 0; i < 13; i++) box(c, 1.12, 1 + i * 0.62, 0.14, 0.37, '#efe5c394');
}
