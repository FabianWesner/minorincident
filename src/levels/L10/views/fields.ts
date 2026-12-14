import { wheelRuts, leafLitter } from './fieldMargins';
import { Rng } from '../../../core/Rng';
import { palette as p } from '../../../data/palette';

type Brush = CanvasRenderingContext2D;
const lengthCm = 3600,
  laneCm = 600,
  vergeCm = 930;
const beds = {
  barley: [p.khakiSeam, p.khakiLight, p.trouserSeam, p.brass],
  orchard: [p.oliveSeam, p.apronSage, p.tealDark, p.foliageLight],
  salvage: [p.pantsCargo, p.khaki, p.uiDark, p.hairSilver],
  lawn: [p.apronOlive, p.oliveLight, p.tealDark, p.gloveKhaki],
  cinders: [p.navySeam, p.trouserViolet, p.uiDark, p.silver],
};
export type Plot = keyof typeof beds;

function wash(c: Brush, start: number, stop: number, ...colors: string[]) {
  const gradient = c.createLinearGradient(0, start, 0, stop);
  colors.forEach((v, i) => gradient.addColorStop(i / (colors.length - 1), v));
  c.fillStyle = gradient;
  c.fillRect(0, start, lengthCm, stop - start);
}

function chips(c: Brush, rng: Rng, depth: number, count: number) {
  for (let i = 0; i < count; i++) {
    c.fillStyle = i % 4 ? p.uiDark + '4c' : p.bone + '57';
    c.fillRect(lengthCm * rng.next(), depth * rng.next(), 2 + 18 * rng.next() ** 3, 1 + 5 * rng.next());
  }
}

/** Course of cut stone, a dark joint and an iron drain every twelve metres. */
export function verge(c: Brush) {
  const rng = new Rng(44, 'rain channel');
  c.scale(c.canvas.width / lengthCm, c.canvas.height / vergeCm);
  for (const z of [0, vergeCm]) {
    c.save();
    c.translate(0, z);
    if (z) c.scale(1, -1);
    wash(c, 0, vergeCm / 2, p.trouserSeam, p.trouserLight, p.pantsDark);
    for (let x = 0; x < lengthCm; x += 120) {
      c.fillStyle = p.uiDark;
      c.fillRect(x, 96, 120, 54);
      c.fillStyle = x % 360 ? p.hairSilver : p.silver;
      c.fillRect(x + 1, 98, 118, 43);
      c.fillStyle = p.shirt;
      c.fillRect(x + 2, 130, 116, 7);
      if (x % 1200) continue;
      c.fillStyle = p.uiDark;
      c.fillRect(x, 28, 82, 63);
      c.fillStyle = p.denimLight;
      for (let dx = 6; dx < 80; dx += 9) c.fillRect(x + dx, 29, 4, 60);
    }
    chips(c, rng, 165, 5500);
    c.restore();
  }
}

export function asphalt(c: Brush) {
  const rng = new Rng(551, 'country road');
  c.scale(c.canvas.width / lengthCm, c.canvas.height / laneCm);
  wash(c, 0, laneCm, p.pantsDark, p.denim, p.plaidBlue, p.denim, p.pantsDark);
  for (const edge of [0, laneCm]) {
    c.save();
    c.translate(0, edge);
    if (edge) c.scale(1, -1);
    wash(c, 38, 63, p.brass, p.hairCopper);
    for (let x = 0; x < lengthCm; x += 125) {
      c.fillStyle = p.navy;
      c.fillRect(x, 38, 34, 25);
      c.fillStyle = p.bandage;
      c.fillRect(x + 2, 42, 13, 17);
    }
    for (const rut of [78, 224]) wash(c, rut - 48, rut + 48, p.navy + '00', p.navy + '85', p.navy + '00');
    for (let x = 0; x < lengthCm; x += 600) {
      c.fillStyle = p.uiDark + '62';
      c.fillRect(x, 0, 4, laneCm / 2);
      c.fillStyle = p.picketWhite;
      c.fillRect(x + 8, 26, 589, 9);
      c.fillStyle = p.brass;
      c.fillRect(x, 288, 318, 9);
      c.fillStyle = p.uiDark;
      c.fillRect(x + 395, 284, 17, 14);
      c.fillStyle = p.windowGlow;
      c.fillRect(x + 396, 285, 13, 9);
      for (let j = 0; j < 20; j++) {
        c.fillStyle = p.uiDark + '64';
        c.fillRect(x + 29 * j, 7, 10, 8);
      }
    }
    c.restore();
  }
  chips(c, rng, laneCm, 23000);
}

/** Tile all four edges, including each stroke crossing a border. */
export function field(c: Brush, kind: Plot) {
  const [base, light, soil, tip] = beds[kind];
  const rng = new Rng(802, kind);
  c.scale(c.canvas.width / lengthCm, c.canvas.height / lengthCm);
  c.fillStyle = base;
  c.fillRect(0, 0, lengthCm, lengthCm);
  for (let i = 0; i < 630; i++) {
    const x = rng.next() * lengthCm,
      z = rng.next() * lengthCm,
      r = 23 + 239 * rng.next() ** 2;
    const turn = rng.next() * 0.43 - 0.18;
    const colour = i % 3 ? light : soil;
    for (const u of [x, x + (x < r ? lengthCm : -lengthCm)])
      for (const v of [z, z + (z < r ? lengthCm : -lengthCm)]) {
        if (u < -r || u > lengthCm + r || v < -r || v > lengthCm + r) continue;
        c.save();
        c.translate(u, v);
        c.rotate(turn);
        c.scale(1, 0.64);
        const pool = c.createRadialGradient(0, 0, r * 0.14, 0, 0, r);
        pool.addColorStop(0, colour + '81');
        pool.addColorStop(1, colour + '00');
        c.fillStyle = pool;
        c.fillRect(-r, -r, 2 * r, 2 * r);
        c.restore();
      }
  }
  if (kind === 'barley' || kind === 'orchard') {
    const pitch = lengthCm / 9;
    for (let y = 0; y < lengthCm; y += pitch)
      wash(c, y, y + pitch, p.navy + '59', p.hairCopper + '7e', p.mustardLight + '56', p.brass + '09', p.navy + '59');
  }
  if (kind === 'barley' || kind === 'lawn') {
    const spacing = kind === 'barley' ? 90 : 300;
    for (let row = 0; row < lengthCm; row += spacing) {
      wash(c, row, row + spacing, soil + '82', light + '60', light + '00', soil + '22');
      if (kind === 'barley')
        for (let x = 0; x < lengthCm; x += 18) {
          const y = row + 20 + 11 * rng.next();
          c.fillStyle = soil;
          c.fillRect(x, y, 7, 6);
          c.fillStyle = tip;
          c.fillRect(x + 1, y - 7 * rng.next(), 4, 9);
        }
    }
  }
  for (let i = 0; i < 1150; i++) {
    const x = rng.next() * (lengthCm - 87),
      z = 18 + rng.next() * (lengthCm - 38);
    for (let k = 0; k < 6; k++) {
      const a = x + k * 13,
        b = z + rng.next() * 9,
        h = 5 + 12 * rng.next();
      c.fillStyle = soil + '72';
      c.fillRect(a, b, 13, 5);
      c.fillStyle = (k % 3 ? light : tip) + '86';
      c.beginPath();
      c.moveTo(a, b);
      c.lineTo(a + 6, b + 1);
      c.lineTo(a + 12, b - h);
      c.fill();
    }
  }
  if (kind === 'orchard' || kind === 'lawn') leafLitter(c, rng);
  if (kind === 'salvage' || kind === 'cinders' || kind === 'barley') wheelRuts(c, rng, soil);
  chips(c, rng, lengthCm, 33000);
}

/** Loading aprons with drainage channels, shallow rain streaks and numbered bays. */
export function serviceApron(c: Brush) {
  const rng = new Rng(512, 'storm drains');
  const depthCm = 1400;
  c.scale(c.canvas.width / lengthCm, c.canvas.height / depthCm);
  wash(c, 0, depthCm, p.pantsDark, p.pantsLight, p.hairSilver, p.pantsDark);
  for (let x = 0; x < lengthCm; x += 450)
    for (let y = 0; y < depthCm; y += 350) {
      c.fillStyle = p.navy + 'ae';
      c.fillRect(x, y, 450, 350);
      c.fillStyle = p.silver + '88';
      c.fillRect(x + 4, y + 4, 446, 346);
      c.fillStyle = rng.next() < 0.45 ? p.navySeam + '8a' : p.asphalt + '7f';
      c.fillRect(x + 7, y + 8, 439, 338);
    }
  for (let i = 0; i < 36; i++) {
    const x = rng.next() * lengthCm,
      y = rng.next() * depthCm;
    for (let j = 0; j < 7; j++) {
      c.fillStyle = j % 3 ? p.denim + '40' : p.plaidBlue + '63';
      c.beginPath();
      c.ellipse(x + j * 35, y + 18 * rng.next(), 56, 11 + rng.next() * 28, -0.08, 0, Math.PI * 2);
      c.fill();
    }
  }
  for (let x = 0; x < lengthCm; x += 300) {
    c.fillStyle = p.shirt + 'c0';
    c.fillRect(x, 57, 9, 420);
    c.fillRect(x, 468, 49, 9);
    c.fillRect(x - 42, 468, 44, 9);
    c.fillStyle = p.uiDark;
    c.fillRect(x, 1239, 300, 42);
    c.fillStyle = p.pantsLight;
    for (let j = 0; j < 30; j++) c.fillRect(x + j * 10, 1240, 4, 40);
    c.fillStyle = p.schoolBusYellow;
    c.fillRect(x, 1180, 219, 11);
  }
  chips(c, rng, depthCm, 20500);
}
