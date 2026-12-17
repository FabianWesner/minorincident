import { mirrorBounds } from './rearView';

export type Brush = CanvasRenderingContext2D;
type Finish = string | CanvasGradient;

export function metal(c: Brush, top: number, bottom: number, ...colors: string[]) {
  const film = c.createLinearGradient(0, top, 0, bottom);
  colors.forEach((v, i) => film.addColorStop(i / (colors.length - 1), v));
  return film;
}

export function pad(c: Brush, finish: Finish, x: number, y: number, w: number, h: number, r: number) {
  c.fillStyle = finish;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

export function disc(c: Brush, fill: Finish, x: number, y: number, r: number, sides = 0) {
  c.fillStyle = fill;
  c.beginPath();
  if (!sides) c.arc(x, y, r, 0, Math.PI * 2);
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * i) / sides;
    c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  c.fill();
}

export function bolt(c: Brush, x: number, y: number, r: number) {
  disc(c, '#060e18', x, y + 1, r + 2);
  disc(c, metal(c, y - r, y + r, '#c7c699', '#637170', '#1f323b'), x, y, r, 6);
  disc(c, '#162329', x, y, 0.44 * r, 6);
}

function jamb(c: Brush) {
  c.save();
  c.transform(1, 0, -0.05, 1, 0, 0);
  pad(c, '#060d18', -16, -32, 102, 810, 40);
  pad(c, metal(c, 0, 720, '#283842', '#132430', '#405056', '#161822'), -15, 0, 93, 739, 32);
  pad(c, '#6d867e', 75, 84, 2, 573, 1);
  pad(c, '#090f19', 0, 54, 63, 562, 28);
  pad(c, metal(c, 110, 599, '#68796e', '#3d4c50', '#1d2c37'), -4, 56, 60, 555, 28);
  for (const y of [81, 211, 468, 579]) bolt(c, 36, y, 9);
  // Rubber grab rail with ridged grips on the inner pillar.
  pad(c, '#0c1821', 35, 240, 32, 193, 10);
  pad(c, '#465861', 40, 244, 20, 182, 7);
  for (let i = 0; i < 18; i++) pad(c, '#16242d', 38, 273 + i * 7, 24, 5, 2);
  for (const y of [116, 530]) pad(c, '#e3a65c', 61, y, 5, 31, 2);
  c.restore();
}

function bonnet(c: Brush) {
  c.beginPath();
  c.moveTo(0, 759);
  c.quadraticCurveTo(720, 621, 1440, 759);
  c.lineTo(1440, 900);
  c.lineTo(0, 900);
  c.fillStyle = metal(c, 683, 766, '#94a091', '#475d59', '#203640', '#101e29');
  c.fill();
  for (let i = 0; i < 9; i++) {
    c.save();
    c.transform(1, -0.083, -0.9, 1, 329 + 29 * i, 715 - i * 2.35);
    pad(c, '#788570', 0, 0, 19, 32, 3);
    pad(c, '#1c3037', 1, 1, 17, 28, 2);
    c.restore();
  }
  for (const y of [737, 745]) pad(c, '#0c141d', 0, y, 1440, 6, 3);
}

function fascia(c: Brush) {
  pad(c, metal(c, 743, 900, '#7c8576', '#3c5355', '#192939', '#070f18'), -34, 749, 1508, 210, 49);
  // Brushed copper lip, with recessed fasteners and amber switch lights.
  pad(c, metal(c, 754, 767, '#ffe4a3', '#b86b38', '#482c29'), 0, 754, 1440, 13, 2);
  for (const x of [37, 168, 312, 425]) bolt(c, x, 761, 5);
  pad(c, '#101d27', 0, 771, 1440, 9, 4);
  pad(c, '#0e1722', 178, 792, 226, 125, 18);
  pad(c, '#495858', 182, 795, 218, 122, 16);
  pad(c, '#0a161c', 187, 800, 208, 112, 12);
  for (let i = 0; i < 7; i++) pad(c, metal(c, 806 + 13 * i, 816 + 13 * i, '#586b65', '#1d323c'), 192, 806 + 13 * i, 198, 9, 4);
  for (const y of [798, 852]) bolt(c, 423, y, 8);
  for (let i = 0; i < 3; i++) {
    const x = 41 + i * 44;
    pad(c, '#0c1a21', x, 801, 35, 60, 6);
    pad(c, metal(c, 805, 856, '#475550', '#1f343f', '#0e1920'), x + 3, 804, 29, 53, 4);
    pad(c, '#76412b', x + 5, 808, 25, 12, 3);
    pad(c, i === 1 ? '#fff1aa' : '#ff9137', x + 7, 810, 21, 8, 2);
  }
  c.font = 'bold 11px monospace';
  c.fillStyle = '#b2af91';
  if (c.getTransform().a > 0) c.fillText('AUX    FAN    CAB', 39, 880);
}

function monitor(c: Brush, w: number, h: number) {
  const box = mirrorBounds(w, h);
  c.save();
  c.translate(box.x, box.y);
  c.scale(box.w / 304, box.h / 80);
  // Paint only outside the opening to keep the actual scene feed clear.
  pad(c, '#0d1721', -22, -138, 44, 96, 7);
  for (const [color, r] of [
    ['#061018', 10],
    ['#455258', 7],
    ['#1b2c37', 5],
    ['#090f18', 3],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(-151 - r, -39 - r, 302 + 2 * r, 78 + 2 * r, 6 + r);
    c.roundRect(-151, -39, 302, 78, 6);
    c.fill('evenodd');
  }
  pad(c, '#091c27cc', -148, -36, 53, 16, 5);
  disc(c, '#82e1c4', -139, -28, 3);
  c.fillStyle = '#f8efd5';
  c.font = 'bold 11px monospace';
  c.fillText('REAR', -131, -24);
  for (const s of [-1, 1]) {
    bolt(c, s * 156, 0, 3);
    for (let i = 0; i < 3; i++) pad(c, '#ecba60aa', s * (36 + i * 16) - 5, 30, 10, 2, 1);
  }
  c.restore();
}

export function surround(c: Brush, w: number, h: number) {
  c.save();
  c.scale(w / 1440, h / 900);
  c.fillStyle = metal(c, 35, 316, '#102632aa', '#34829120', '#305e8400');
  c.fillRect(0, 0, 1440, 316);
  pad(c, '#0c1421', -10, -50, 1460, 87, 20);
  pad(c, metal(c, 0, 27, '#131d29', '#354453', '#64726f'), -10, -50, 1460, 77, 20);
  for (let i = 0; i < 2; i++) {
    c.save();
    if (i) {
      c.translate(1440, 0);
      c.scale(-1, 1);
    }
    c.beginPath();
    c.rect(0, 0, 720.5, 900);
    c.clip();
    bonnet(c);
    jamb(c);
    fascia(c);
    for (const x of [133, 244, 544, 648]) bolt(c, x, 14, 7);
    c.restore();
  }
  c.restore();
  monitor(c, w, h);
}
