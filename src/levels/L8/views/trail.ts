import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';
import { palette } from '../../../data/palette';
import { Rng } from '../../../core/Rng';
type Brush = CanvasRenderingContext2D;

export function paw(c: Brush, x: number, y: number, r: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(-0.64, 0.387);
  c.bezierCurveTo(-0.467, -0.464, 0.417, -0.517, 0.641, 0.398);
  c.bezierCurveTo(0.794, 1.052, 0.232, 0.67, 0, 0.67);
  c.bezierCurveTo(-0.252, 0.67, -0.751, 1.004, -0.64, 0.387);
  c.fill();
  for (let i = 0; i < 4; i++) {
    const u = i - 1.5;
    c.beginPath();
    c.ellipse(u * 0.458, -0.726 + 0.248 * u * u, 0.204, 0.299, u * 0.35, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

export function marker(c: Brush, label: string, number: number) {
  const color = [
    sea,
    palette.redShadow,
    palette.hairCopper,
    palette.eyeBrown,
    palette.foliageDark,
    palette.backpackBlue,
    palette.hairBrown,
  ][number % 7];
  box(c, 0, 0, 640, 316, bone, 23);
  box(c, 8, 7, 624, 302, color, 18);
  box(c, 18, 18, 604, 279, sea, 13);
  box(c, 27, 27, 586, 261, color, 10);
  disc(c, 124, 153, 76, sea);
  paw(c, 124, 157, 58, honey);
  c.fillStyle = honey;
  c.font = 'bold 31px sans-serif';
  c.fillText(number ? 'TRAIL   /   0' + number : 'SUNSET GROVE', 405, 83, 346);
  c.fillStyle = bone;
  c.font = '900 79px sans-serif';
  c.fillText(label, 406, 166, 355);
  box(c, 226, 223, 362, 7, honey);
  for (const x of [37, 603]) for (const y of [37, 279]) disc(c, x, y, 6, honey);
}

function mosaic(c: Brush, r: number, step: number, count: number) {
  const arc = (Math.PI * 2) / count;
  for (let k = 0; k < count; k++) {
    const a = arc * k;
    c.fillStyle = [palette.khakiLight, '#d7ad87', '#c68e62', '#e6ba8e'][(k + Math.floor(r / step)) % 4];
    c.beginPath();
    c.arc(0, 0, r, a + 0.002, a + arc - 0.002);
    c.arc(0, 0, r - step + 2, a + arc - 0.002, a + 0.002, true);
    c.fill();
  }
}

/** A glazed compass rose set into the original court. */
export function compass(c: Brush, entry = false) {
  const r = new Rng(51, 'tile');
  const w = c.canvas.width,
    h = c.canvas.height;
  c.scale(w / 1024, h / 1024);
  box(c, 0, 0, 1024, 1024, '#653d37');
  c.translate(512, 512);
  for (let k = 0; k < 16; k++) mosaic(c, 795 - k * 39, 39, 99 - k * 4);
  if (entry) {
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      box(c, -512, -512, 1024, 76, sea);
      box(c, -512, -447, 1024, 6, honey);
      for (let x = -461; x < 484; x += 92) paw(c, x, -472, 24, bone);
    }
    disc(c, 0, 0, 428, sea);
    disc(c, 0, 0, 414, honey);
    disc(c, 0, 0, 404, '#317e78');
  }
  for (let j = 0; j < 20; j++) {
    c.rotate(Math.PI * 0.1);
    c.beginPath();
    c.moveTo(-33, 232);
    c.lineTo(0, j % 5 === 0 ? 437 : 328);
    c.lineTo(32, 232);
    c.closePath();
    c.fillStyle = entry ? (j % 5 ? honey : bone) : j % 5 === 0 ? sea : palette.hairCopper;
    c.fill();
  }
  disc(c, 0, 0, 246, sea);
  disc(c, 0, 0, 234, honey);
  disc(c, 0, 0, 223, sea);
  for (let j = 0; j < 48; j++) {
    c.rotate(Math.PI / 24);
    box(c, -8, 192, 16, 24, j % 3 ? bone : honey, 3);
  }
  disc(c, 0, 0, 184, honey);
  disc(c, 0, 0, 176, '#237673');
  paw(c, 0, 15, 144, honey);
  if (entry) {
    c.fillStyle = bone;
    c.font = '900 82px sans-serif';
    box(c, -213, 271, 426, 108, sea, 31);
    c.fillStyle = bone;
    c.fillText('Z O O', 0, 329, 357);
  }
  // Cut the emblem into glazed tesserae with chipped edges and a diagonal reflection.
  const tile = entry ? 32 : 16;
  for (let y = -512; y < 512; y += tile)
    for (let x = -512; x < 512; x += tile) {
      box(c, x, y, tile, tile, r.next() < 0.5 ? '#190e351c' : '#ffe6ad17');
      box(c, x, y, tile, 2, '#24173089');
      box(c, x, y, 2, tile, '#24173079');
      box(c, x + 2, y + 2, tile - 4, 2, '#fffada77');
    }
  const gleam = c.createLinearGradient(-512, -512, 512, 512);
  gleam.addColorStop(0, '#1c164680');
  gleam.addColorStop(0.48, '#29275408');
  gleam.addColorStop(0.61, '#ffecaf68');
  gleam.addColorStop(0.78, '#ffd67808');
  gleam.addColorStop(1, '#23163b85');
  c.fillStyle = gleam;
  c.fillRect(-512, -512, 1024, 1024);
  for (let j = 0; j < 23000; j++) {
    c.fillStyle = j % 2 ? '#ffffff24' : '#40243930';
    c.fillRect(r.next() * 1024 - 512, r.next() * 1024 - 512, r.next() * 4, 1 + r.next() * 3);
  }
}

export function depot(c: Brush) {
  c.scale(c.canvas.width / 512, c.canvas.height / 1024);
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 4; i++) {
      const x = i * 128,
        z = j * 86;
      box(c, x, z, 128, 86, '#393241');
      box(c, x + 1, z + 1, 126, 84, ['#665961', '#685e60', '#65585b'][(i + j) % 3]);
      box(c, x + 1, z + 1, 125, 1, '#a39682');
    }
  for (const x of [15, 467])
    for (let i = 0; i < 17; i++) {
      box(c, x, i * 62, 31, 34, honey);
      box(c, x, i * 62 + 34, 31, 28, sea);
    }
  c.fillStyle = bone;
  c.font = '900 68px sans-serif';
  c.fillText('SERVICE', 256, 772, 337);
  box(c, 52, 813, 408, 176, sea, 18);
  for (let i = 0; i < 4; i++) {
    const x = 81 + i * 95;
    paw(c, x + 24, 899, 44, i % 2 ? bone : honey);
  }
  for (const x of [111, 298]) {
    box(c, x, 0, 28, 802, '#27172a66');
    for (let i = 0; i < 81; i++) box(c, x - 4, i * 10, 36, 4, '#17081655');
  }
}
