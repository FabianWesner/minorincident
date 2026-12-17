import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import type { Placement } from '../../../content/districts/types';
import { wheelRuts, leafLitter, fallowFlowers } from './fieldMargins';
import { Rng } from '../../../core/Rng';
import { palette as p } from '../../../data/palette';

type Brush = CanvasRenderingContext2D;
const lengthCm = 3600,
  laneCm = 600,
  vergeCm = 930;
const beds = {
  barley: ['#957338', '#f7b755', '#503245', '#ffe39b'],
  orchard: ['#54783a', '#b7c449', '#263548', '#ffc753'],
  salvage: [p.pantsCargo, p.khaki, p.uiDark, p.hairSilver],
  cordon: ['#5a693a', '#a39850', '#332c3d', '#ebaf42'],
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
      r = 34 + 346 * rng.next() ** 3;
    const turn = rng.next() * 0.43 - 0.18;
    const colour = i % 3 ? (i % 7 ? light : tip) : soil;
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
  if (kind === 'cordon' || kind === 'salvage') serviceWalk(c, rng);
  else if (kind !== 'cinders') headlands(c, kind, soil, tip);
  // Broken stubble follows the drill, without washing the entire plot in stripes.
  if (kind === 'barley') {
    const rowPitchCm = 90,
      stalkPitchCm = 18;
    for (let row = 0; row < lengthCm; row += rowPitchCm)
      for (let x = 0; x < lengthCm; x += stalkPitchCm) {
        const y = row + 37 + 16 * Math.sin((x * Math.PI * 4) / lengthCm) + 17 * rng.next();
        if (rng.next() < 0.28) continue;
        c.fillStyle = soil;
        c.fillRect(x, y, 7, 6);
        c.fillStyle = tip;
        c.fillRect(x + 1, y - 7 * rng.next(), 4, 9);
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
  if (kind === 'barley' || kind === 'orchard') fallowFlowers(c, rng);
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
  // The same apron spans narrow service roads and wide evacuation lots.
  // Use striped loading zones that can stretch across either width.
  const stallCm = 300;
  c.fillStyle = p.navy + 'bf';
  c.fillRect(0, 494, lengthCm, 72);
  for (let x = 0; x < lengthCm; x += stallCm) {
    c.fillStyle = p.schoolBusYellow + 'db';
    for (let offset = 0; offset < stallCm; offset += 100) {
      const start = x + offset;
      c.beginPath();
      c.moveTo(start, 500);
      c.lineTo(start + 42, 500);
      c.lineTo(start + 98, 560);
      c.lineTo(start + 56, 560);
      c.fill();
    }
    if (x % (3 * stallCm)) continue;
    c.fillStyle = p.navy + 'a4';
    c.fillRect(x + 12, 57, stallCm - 24, 408);
    c.fillStyle = p.schoolBusYellow + 'bf';
    for (let y = 63; y < 360; y += 86) {
      c.beginPath();
      c.moveTo(x + 20, y);
      c.lineTo(x + stallCm - 20, y + 100);
      c.lineTo(x + stallCm - 20, y + 126);
      c.lineTo(x + 20, y + 26);
      c.fill();
    }
  }
  chips(c, rng, depthCm, 20500);
}

// Paired tractor impressions between the banks. The centre line and tangent
// meet at both tile boundaries, even where an orchard blends into stubble.
function headlands(c: Brush, kind: Plot, soil: string, tip: string) {
  const rng = new Rng(119, kind);
  const pitch = lengthCm / 3;
  const wild = kind === 'orchard' || kind === 'lawn';
  const step = 6;
  const petals = [soil, wild ? '#3f6827' : '#ba652c', tip, '#ffecac', wild ? '#ff6975' : '#e89228'];
  for (let row = 0; row < 3; row++) {
    const bank = (row + 0.5) * pitch;
    const phase = row * 1.7;
    for (let x = 0; x < lengthCm; x += step) {
      const angle = (x * Math.PI * 2) / lengthCm;
      const y = bank + 136 * Math.sin(angle + phase) + 58 * Math.sin(angle * 2 + phase);
      for (const side of [-1, 1]) {
        const edge = y + side * (183 + 20 * Math.cos(3 * angle + side) + 32 * rng.next());
        c.globalAlpha = 0.65 + 0.32 * Math.sin(angle * (2 + row) + phase);
        c.fillStyle = wild ? '#b29358a0' : '#9a5945b0';
        c.fillRect(x, y, step, edge - y);
        const rut = y + side * 87;
        c.fillStyle = '#452e42a4';
        c.fillRect(x, rut - 26, step, 52);
        c.fillStyle = '#ffd38a94';
        c.fillRect(x, rut - 28, step, 7);
        c.fillStyle = soil + 'ba';
        c.fillRect(x, rut - 18, step, x % 30 < 12 ? 34 : 5);
        c.fillStyle = soil + 'b0';
        c.fillRect(x, edge, step, side * (36 + rng.next() * 62));
        c.globalAlpha = 1;
        if (x < 40 || x > lengthCm - 40) continue;
        c.fillStyle = tip + 'ba';
        c.fillRect(x, edge, step, side * (6 + 24 * rng.next()));
        const patch = Math.sin(angle * (4 + row) + phase * side) + Math.cos(angle * 11 + side);
        if (patch < rng.next() - 0.95) continue;
        const z = edge + side * (45 + 105 * rng.next());
        const layers = 2 + Math.floor(4 * rng.next());
        for (let leaf = 0; leaf < layers; leaf++) {
          c.fillStyle = petals[leaf];
          c.beginPath();
          c.ellipse(x, z - leaf * 6, 32 - leaf * 6, 14 - leaf * 2, leaf * 2.4 + rng.next(), 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  }
}

// Precast paths through the cordon, with chipped yellow margins and drains.
function serviceWalk(c: Brush, rng: Rng) {
  const panel = lengthCm / 18;
  for (let bank = panel * 3; bank < lengthCm; bank += panel * 6) {
    for (let x = 0; x < lengthCm; x += panel) {
      c.fillStyle = '#332938ab';
      c.fillRect(x, bank - 160, panel, 340);
      c.fillStyle = rng.next() < 0.5 ? '#95847a' : '#827a76';
      c.fillRect(x + 2, bank - 154, panel - 5, 305);
      c.fillStyle = '#f8c88599';
      c.fillRect(x + 2, bank - 154, panel - 5, 6);
      c.fillStyle = '#ffba34';
      c.fillRect(x + 4, bank + 117, panel - 12, 16);
      if (x % (panel * 3) === 0) {
        c.fillStyle = '#32313d';
        c.fillRect(x + 35, bank - 117, 126, 56);
        c.fillStyle = '#97959a';
        for (let i = 40; i < 160; i += 13) c.fillRect(x + i, bank - 115, 5, 50);
      }
      for (let i = 0; i < 110; i++) {
        c.fillStyle = i % 4 ? '#32253650' : '#ffce845a';
        c.fillRect(x + 175 * rng.next(), bank + 320 * rng.next() - 160, 4 + rng.next() * 20, 4 + rng.next() * 7);
      }
    }
  }
}

/** One indexed ground batch under the ten drills in each farm tile.
 * A half-turn leaves the symmetrical spacing unchanged. */
export function furrows(placements: readonly Placement[]) {
  const pos: number[] = [],
    uv: number[] = [],
    tris: number[] = [];
  const halfWidth = 5.4,
    halfDepth = 5.45;
  for (const {
    assetId,
    position: [x, y, z],
    scale: [sx, , sz],
  } of placements) {
    if (assetId !== 'veg.corn-block') continue;
    const i = pos.length / 3;
    for (const dz of [-halfDepth, halfDepth]) for (const dx of [-halfWidth, halfWidth]) pos.push(x + dx * sx, y + 0.0002, z + dz * sz);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    tris.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(tris);
  geometry.computeVertexNormals();
  return geometry;
}

export function tilledSoil(c: Brush) {
  const pitch = c.canvas.width / 10;
  const rng = new Rng(902, 'seedbed');
  for (let i = 0; i < 10; i++) {
    const x = i * pitch;
    const bed = c.createLinearGradient(x, 0, x + pitch, 0);
    bed.addColorStop(0, '#614033');
    bed.addColorStop(0.23, '#d59450');
    bed.addColorStop(0.5, '#402938');
    bed.addColorStop(0.82, '#a26539');
    bed.addColorStop(1, '#614033');
    c.fillStyle = bed;
    c.fillRect(x, 0, pitch, c.canvas.height);
  }
  c.scale(c.canvas.width / lengthCm, 1);
  chips(c, rng, c.canvas.height, 3100);
}
