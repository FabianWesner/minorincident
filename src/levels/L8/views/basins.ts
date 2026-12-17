import { pond } from '../shallows';
import { paw } from './trail';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { box, disc, honey } from '../../../render/district/signCanvas';
import type { L8BossId } from '../data/bosses';

type Brush = CanvasRenderingContext2D;
export const basinHeight = 0.148;
const sheet = 1024,
  centre = sheet / 2;
const habitatColors: Record<L8BossId, readonly string[]> = {
  lion: ['#f4d293', '#b6976b', '#645453', '#809052'],
  zebra: ['#e3bf74', '#c09758', '#7b5c45', '#8bad53'],
  flamingo: ['#f4c680', '#ca9263', '#6c6860', '#6fa963'],
  monkey: ['#c39264', '#98624b', '#604541', '#57774a'],
  gorilla: ['#d8ba85', '#897752', '#2b4138', '#558642'],
  elephant: ['#cb9d68', '#a9755d', '#61463b', '#818c4e'],
};

function leaf(c: Brush, x: number, y: number, d: number, a: number, ink: string) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.beginPath();
  c.moveTo(-d, 0);
  c.quadraticCurveTo(0, -d, d, 0);
  c.quadraticCurveTo(0, d * 0.64, -d, 0);
  c.fillStyle = ink;
  c.fill();
  c.restore();
}

/** The draw is full of translucent edges, so a charge lane has firm contrast
 * even when a herd crosses from the sandy centre to the perimeter. */
export function basin(c: Brush, id: L8BossId) {
  const r = new Rng(812 + id.length, 'alluvium');
  c.scale(c.canvas.width / sheet, c.canvas.height / sheet);
  const [sun, earth, shade, green] = habitatColors[id];
  const base = c.createRadialGradient(520, 536, 28, centre, centre, 692);
  base.addColorStop(0, sun);
  base.addColorStop(0.58, earth);
  base.addColorStop(1, shade);
  c.fillStyle = base;
  c.fillRect(0, 0, sheet, sheet);
  for (let i = 0; i < 230; i++) {
    const x = r.next() * sheet,
      z = r.next() * sheet,
      reach = r.next() * 192 + 13;
    const g = c.createRadialGradient(x, z, 0, x, z, reach);
    const color = i % 3 ? earth : shade;
    g.addColorStop(0, color + '59');
    g.addColorStop(1, color + '00');
    c.fillStyle = g;
    c.fillRect(x - reach, z - reach, reach * 2, reach * 2);
  }
  for (let i = 0; i < 500; i++) {
    const a = i * 2.39996,
      x = centre + Math.sin(a) * 640,
      z = centre + Math.cos(a) * 640;
    disc(c, x, z, 45 + r.next() * 116, green + '45');
  }
  for (let i = 0; i < 19000; i++) {
    const x = r.next() * sheet,
      z = r.next() * sheet,
      d = r.next() * 5;
    c.fillStyle = i % 3 ? shade + '3b' : sun + '63';
    c.fillRect(x, z, d, 1 + d * 0.33);
    if (i % 27 === 0) {
      const size = 2 + r.next() * 6;
      box(c, x - size, z, size * 2, size, shade + '94', size * 0.46);
      box(c, x - size, z - 2, size * 1.86, size, earth, size * 0.46);
      box(c, x - size + 2, z - 2, size * 1.14, 1.8, sun);
    }
  }
  if (id === 'flamingo') water(c, r);
  if (id === 'lion' || id === 'elephant' || id === 'zebra') wash(c, id);
  if (id === 'zebra' || id === 'elephant' || id === 'lion') palmShade(c);
  if (id === 'lion') spoor(c, r);
  if (id === 'gorilla' || id === 'monkey') canopyFloor(c, r);
  if (id === 'gorilla') boardwalk(c, r);
  if (id === 'elephant') ruts(c);
  for (let i = 0; i < 360; i++) {
    const x = r.next() * sheet,
      z = r.next() * sheet;
    if (Math.min(x, z, sheet - x, sheet - z) > 136) continue;
    for (let j = 0; j < 5; j++) {
      const u = x + r.next() * 36,
        v = z + r.next() * 48;
      const d = 4 + r.next() * 12,
        a = r.next() * 6;
      leaf(c, u + 1, v + 2, d, a, shade + '88');
      leaf(c, u, v, d, a, [green, sun, earth, palette.hairCopper][j % 4]);
    }
  }
}

// A pale dry stream through the savanna. Water has cut a dark shelf
// into the outside bend. Small, bright chips mark the gravel bed.
function wash(c: Brush, id: L8BossId) {
  const r = new Rng(762 + id.length, 'wadi');
  c.save();
  if (id === 'elephant') {
    c.translate(sheet, sheet);
    c.rotate(Math.PI);
  } else if (id === 'zebra') {
    c.translate(sheet, 0);
    c.rotate(Math.PI / 2);
  }
  // Deposits split around the bend and taper into the soil. Layer
  // translucent silt first, then leave gravel on the outer bank.
  const stations = 118;
  for (const gravel of [false, true]) {
    for (let i = 0; i < stations; i++) {
      const t = i / stations;
      const x = t * sheet;
      const y = 520 + 176 * Math.sin(t * 8 + 2.7) + 32 * Math.sin(t * 22);
      const width = 64 + 36 * Math.sin(t * 16) + r.next() * 37;
      if (!gravel) {
        const silt = c.createRadialGradient(x, y, 0, x, y, width * 1.7);
        silt.addColorStop(0, '#dbb88837');
        silt.addColorStop(0.56, '#eabf871b');
        silt.addColorStop(0.84, '#58423112');
        silt.addColorStop(1, '#48383500');
        c.fillStyle = silt;
        c.fillRect(x - width * 2, y - width * 2, width * 4, width * 4);
        continue;
      }
      for (let j = 0; j < 8; j++) {
        const u = x + r.next() * 55;
        const v = y + width * (r.next() * 2 - 1) + 47 * Math.cos(t * 13);
        const size = 1 + r.next() ** 3 * 11;
        box(c, u, v, size * 1.5, size, '#59433691', size / 2);
        box(c, u, v - size * 0.26, size * 1.43, size * 0.7, j % 2 ? '#f5cb92' : '#c1986b', size / 2);
      }
    }
  }
  c.restore();
}

function spoor(c: Brush, r: Rng) {
  // Fading left/right prints and three grooves at the end of each run.
  for (const [x, y, a] of [
    [342, 302, -0.76],
    [597, 563, 0.982],
    [178, 843, 0.505],
  ]) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    for (let i = 0; i < 11; i++) {
      const u = (i % 2 ? 7 : -7) + 15 * Math.sin(0.63 * i),
        v = 116 - i * 29;
      c.globalAlpha = 0.72 - 0.036 * i;
      paw(c, u, v + 2, 9, '#ffdb8d');
      paw(c, u, v, 9, '#724535');
    }
    for (let k = -1; k <= 1; k++) {
      const u = 8 * k;
      c.beginPath();
      c.moveTo(u, -175);
      c.quadraticCurveTo(u + 4, -194, u + 14, -224 + 17 * r.next());
      c.lineTo(u + 4, -175);
      c.fillStyle = '#542e22';
      c.fill();
    }
    c.restore();
  }
}

// A current drags the contaminant out in ribbons. The pale teal bank and
// dark wine centre leave room for the brighter red strike indicators.
function deepWater(c: Brush, r: Rng) {
  c.save();
  // One translucent falloff lets the painted bed show through in the shallows.
  const depth = c.createRadialGradient(495, 453, 65, 495, 453, 360);
  depth.addColorStop(0, '#073347a6');
  depth.addColorStop(0.65, '#10626966');
  depth.addColorStop(1, '#41968700');
  c.fillStyle = depth;
  c.fillRect(135, 93, 720, 720);
  for (let i = 0; i < 71; i++) {
    const y = 275 + r.next() * 462,
      x = 432 + Math.sin(y * 0.017) * 111;
    c.beginPath();
    c.moveTo(x - 200, y);
    c.bezierCurveTo(x - 25, y - 48, x - 37, y + 97, x + 262, y - 39);
    c.strokeStyle = i % 3 ? '#82d6cc30' : '#ffc8904a';
    c.lineWidth = r.next() * 6;
    c.stroke();
  }
  c.restore();
}

function water(c: Brush, r: Rng) {
  const shore = new Path2D();
  for (const [x,z] of pond) shore.lineTo((x/28+.5)*sheet,((z+32)/28+.5)*sheet);
  shore.closePath();
  c.save();
  c.lineJoin = 'round';
  for (const [w, color] of [
    [48, '#ffe2a0'],
    [32, '#bd8865'],
    [23, '#568881'],
    [17, '#51b5ab'],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke(shore);
  }
  const depth = c.createLinearGradient(650, 170, 451, 899);
  depth.addColorStop(0, '#1f5567');
  depth.addColorStop(0.42, '#167588');
  depth.addColorStop(0.79, '#278b8a');
  depth.addColorStop(1, '#67c2aa');
  c.fillStyle = depth;
  c.fill(shore);
  c.clip(shore);
  deepWater(c, r);
  for (let i = 0; i < 2600; i++) {
    const x = r.next() * sheet,
      y = r.next() * sheet;
    const reflection = Math.abs(x - 307 - 33 * Math.sin(y * 0.048)) < 72 || Math.abs(x - 737 + 27 * Math.sin(y * 0.059)) < 38;
    c.fillStyle = reflection && i % 3 === 0 ? '#ffd88a8c' : i % 2 ? '#8edbd74f' : '#163b4b42';
    c.fillRect(x, y, 5 + r.next() * 32, 1 + r.next() * 3);
  }
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4,
      x = centre + 291 * Math.cos(a),
      y = centre + 255 * Math.sin(a);
    for (let j = 0; j < 6; j++) {
      const u = x + r.next() * 104 - 56,
        v = y + r.next() * 75 - 38,
        d = 7 + r.next() * 12;
      disc(c, u, v + 3, d, '#133952a3');
      c.beginPath();
      c.moveTo(u, v);
      c.arc(u, v, d, a, a + 5.73);
      c.closePath();
      c.fillStyle = j % 2 ? '#72ab5e' : '#478b56';
      c.fill();
      if (j === 0) for (let k = 0; k < 6; k++) leaf(c, u + 5 * Math.cos(k), v + 5 * Math.sin(k), 6, k, palette.corgiPink);
    }
  }
  c.restore();
  c.lineWidth = 3;
  c.strokeStyle = '#c2ffdf';
  c.setLineDash([17, 11, 45, 7, 6, 36]);
  c.stroke(shore);
  c.setLineDash([]);
}

// The parcel truck faces north, four metres east of the yard centre.
// Its tyres leave paired herringbone impressions, worn away in patches.
function ruts(c: Brush) {
  const scale = sheet / 28;
  const truck = centre + 4 * scale;
  const r = new Rng(53, 'tyre wear');
  for (const wheel of [-1, 1]) {
    const x = truck + wheel * 1.11 * scale;
    for (let y = centre - scale; y < sheet; y += 7) {
      c.save();
      const turn = Math.max(0, y - centre - 4 * scale) / sheet;
      c.translate(x - turn * turn * sheet, y);
      c.rotate(2 * turn);
      c.globalAlpha *= (0.54 + r.next() * 0.46) * Math.min(1, (sheet - y) / 80);
      box(c, -6, 0, 12, 8, '#67433145');
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.rotate(0.47);
        box(c, 0, 0, 7, 3, '#4e302477');
        box(c, 0, 3, 6, 1, '#ffd38886');
        c.restore();
      }
      disc(c, r.next() * 18 - 9, r.next() * 7, r.next() * 2, '#99674a');
      c.restore();
    }
  }
}

function boardwalk(c: Brush, r: Rng) {
  for (const side of [-1, 1])
    for (let i = 0; i < 62; i++) {
      const x = side < 0 ? 0 : 903,
        y = i * 16.8;
      box(c, x, y, 122, 16.3, i % 4 ? '#82553c' : '#99674a', 1);
      box(c, x + 3, y, 118, 2, '#d7a665');
      for (const a of [9, 104]) disc(c, a + x, y + r.next() * 4 + 6, 2, palette.hairShadow);
      if (i % 5 === 0) box(c, x + 9, y + 10, 96, 1, honey);
    }
}

// Patches of leaf litter and broken light below the high canopy.
function canopyFloor(c: Brush, r: Rng) {
  const pools = 42;
  for (let i = 0; i < pools; i++) {
    const x = r.next() * sheet,
      y = r.next() * sheet;
    const d = 48 + r.next() * 104;
    const g = c.createRadialGradient(x, y, 0, x, y, d);
    g.addColorStop(0, i % 3 ? '#224734ad' : '#ffe89b8f');
    g.addColorStop(1, '#364b2600');
    c.fillStyle = g;
    c.fillRect(x - d, y - d, d * 2, d * 2);
    for (let j = 0; j < 26; j++) {
      const u = x + (r.next() - 0.5) * d,
        v = y + (r.next() - 0.5) * d;
      const a = r.next() * Math.PI,
        span = 3 + r.next() * 8;
      leaf(c, u + 2, v + 3, span, a, '#152a2999');
      leaf(c, u, v, span, a, j % 4 ? '#819747' : '#d79a45');
    }
  }
}

// Project broken fans of shade inwards from the dry paddock banks.
function palmShade(c: Brush) {
  const r = new Rng(104, 'fronds');
  for (const [x, y] of [
    [95, 216],
    [320, 996],
    [892, 733],
    [695, 58],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(1, 0.74);
    for (let i = 0; i < 9; i++) {
      c.rotate(0.7);
      const reach = 178 + r.next() * 157;
      for (let j = 0; j < 17; j++) {
        const t = j / 17;
        const span = 10 + Math.sin(t * Math.PI) * 29;
        for (const side of [-1, 1]) {
          leaf(c, reach * t, side * span * 0.68, span, side * (0.98 - t * 0.49), '#24183739');
        }
      }
    }
    c.restore();
  }
}
