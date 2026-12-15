import { Rng } from '../../../core/Rng';
type Brush = CanvasRenderingContext2D;
const amber = '#ecad4c',
  white = '#e5debd',
  joint = '#343443',
  edge = '#968581';
const metre = 64;

function concrete(c: Brush, w: number, d: number) {
  c.scale(c.canvas.width / w, c.canvas.height / d);
  c.fillStyle = joint;
  c.fillRect(0, 0, w, d);
  const slabs = ['#645e65', '#6e696d', '#675f63', '#676369'];
  const r = new Rng(155, 'cast concrete');
  for (let i = 0; i < w; i += 4)
    for (let j = 0; j < d; j += 4) {
      c.fillStyle = slabs[Math.floor(r.next() * slabs.length)];
      c.fillRect(i + 0.02, j + 0.02, 3.966, 3.96);
      c.fillStyle = edge;
      c.fillRect(i + 0.031, j + 0.062, 3.87, 0.043);
      if (i > 0 && j > 0)
        for (const k of [-1, 1]) {
          c.fillStyle = joint;
          c.fillRect(i + k * 0.18 - 0.05, j + 0.083, 0.093, 0.149);
        }
    }
}

function rubber(c: Brush, w: number, d: number) {
  const r = new Rng(872, 'air brakes');
  for (let i = 0; i < 32; i++) {
    c.save();
    c.translate(r.next() * w, r.next() * d);
    c.rotate((r.next() - 0.5) * 0.51);
    for (const z of [-1.12, 1.12]) {
      c.fillStyle = '#18142045';
      c.fillRect(0, z, r.next() * 7, 0.21);
      c.fillStyle = '#1b172544';
      c.fillRect(0, z + 0.223, r.next() * 6, 0.093);
    }
    c.restore();
  }
  for (let i = 0; i < w * d * 24; i++) {
    c.fillStyle = i % 4 ? '#36242b52' : '#f6d79e66';
    c.fillRect(r.next() * w, r.next() * d, r.next() * 0.23, 0.02 + r.next() * 0.047);
  }
}

function hatch(c: Brush, width: number, band: number) {
  c.fillStyle = joint;
  c.fillRect(0, 0, width, band);
  c.save();
  c.beginPath();
  c.rect(0, 0, width, band);
  c.clip();
  c.transform(1, 0, 0.61, 1, 0, 0);
  c.fillStyle = amber;
  for (let x = -1; x < width; x += 0.83) c.fillRect(x, 0, 0.37, band);
  c.restore();
}

function arrow(c: Brush, x: number, z: number) {
  c.fillStyle = white;
  c.fillRect(x - 1.6, z - 0.197, 2.4, 0.394);
  c.beginPath();
  c.moveTo(x + 0.34, z - 0.78);
  c.lineTo(x + 1.86, z);
  c.lineTo(x + 0.34, z + 0.78);
  c.fill();
}

// Longitudinal pull-through bays share the three queue centrelines
// of the approaching convoy. The middle stays legible during the hold.
export function transfer(c: Brush) {
  const width = 32,
    depth = 60;
  concrete(c, width, depth);
  // Reflective borders set each transfer lane apart from the foot crossing.
  for (const z of [18, 30, 42]) {
    for (const side of [-1, 1]) {
      c.save();
      c.translate(5.5, z + side * 3.6);
      hatch(c, 25, 0.64);
      c.restore();
    }
  }
  for (const z of [18, 30, 42]) {
    c.fillStyle = '#086775be';
    c.fillRect(1, z - 3, 30, 6);
    c.fillStyle = '#122e41';
    c.beginPath();
    c.arc(14.98, z, 2.5, 0, 2 * Math.PI);
    c.fill();
    for (const k of [-1, 1]) {
      c.fillStyle = white;
      c.fillRect(1, z + k * 3.1, 30, 0.138);
      for (let x = 1; x < 32; x += 7) c.fillRect(x, z + k * 2.7 - 0.41, 0.128, 0.86);
      c.fillStyle = joint;
      c.fillRect(1.7, z + k * 4.29, 28, 0.32);
      c.fillStyle = edge;
      for (let x = 1.7; x < 29.67; x += 0.24) c.fillRect(x, z + k * 4.29, 0.061, 0.32);
    }
    for (const x of [7.6, 22.64]) arrow(c, x, z);
    c.strokeStyle = amber;
    c.lineWidth = 0.21;
    c.beginPath();
    c.arc(14.98, z, 2.31, 0, 2 * Math.PI);
    c.stroke();
    c.save();
    c.translate(14.98, z);
    c.rotate(Math.PI / 2);
    c.scale(1 / metre, 1 / metre);
    c.fillStyle = amber;
    c.font = '900 170px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String((z - 6) / 12), 0, 0);
    c.restore();
  }
  for (const z of [3.3, 9.42, 49.57, 55.7]) {
    c.save();
    c.translate(0, z);
    hatch(c, width, 0.88);
    c.restore();
  }
  c.fillStyle = white;
  for (let i = 0; i < 31; i++) c.fillRect(2.48, 11.86 + 1.19 * i, 2.89, 0.52);
  rubber(c, width, depth);
}

export function approach(c: Brush) {
  const width = 26,
    depth = 12;
  concrete(c, width, depth);
  for (let x = 2; x < width; x += 5.84) {
    c.fillStyle = joint;
    c.fillRect(x, 0, 0.28, depth);
    for (const offset of [0.046, 0.188]) {
      c.fillStyle = '#a5a2a3';
      c.fillRect(x + offset, 0, 0.047, depth);
    }
  }
  for (const z of [0, 9.4]) {
    c.fillStyle = '#16466bc2';
    c.fillRect(0, z, width, 2.6);
    for (let x = 1; x < width; x += 2) {
      c.fillStyle = '#ffa83c';
      c.fillRect(x, z + 1.22, 0.27, 0.33);
    }
  }
  for (const z of [0, 11.28]) {
    c.save();
    c.translate(0, z);
    hatch(c, width, 0.72);
    c.restore();
  }
  for (const z of [1.01, 10.87, 5.78, 6.09]) {
    c.fillStyle = z > 2 && z < 10 ? amber : white;
    c.fillRect(0, z, width, 0.128);
  }
  for (const x of [5, 17]) for (const z of [3.3, 8.7]) arrow(c, x, z);
  rubber(c, width, depth);
}

// The runoff stops against both abutments. Break up the burnt tyre path
// where the truck lands beyond the railing.
export function shoulder(c: Brush) {
  const r = new Rng(528, 'river gravel');
  const w = c.canvas.width,
    h = c.canvas.height;
  const layer = c.createLinearGradient(0, 0, 0, h);
  layer.addColorStop(0, '#444151');
  layer.addColorStop(0.38, '#77685c');
  layer.addColorStop(1, '#595236');
  c.fillStyle = layer;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 9600; i++) {
    const x = r.next() * w,
      y = r.next() * h;
    c.fillStyle = ['#a28b768c', '#c798636b', '#301f2988', '#44393d48'][i % 4];
    c.beginPath();
    c.ellipse(x, y, r.next() * 3.73 + 0.68, r.next() * 2.3 + 0.45, r.next() * 3, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 62; i++) {
    c.fillStyle = '#2723316b';
    c.fillRect(r.next() * w, r.next() ** 2 * h * 0.71, r.next() * w * 0.18, r.next() * 5);
  }
}

/** Box junction on the exit side of each crossing. */
export const apronLength = 12;
export function railApron(c: Brush, depth: number) {
  concrete(c, apronLength, depth);
  const border = 0.42;
  c.fillStyle = '#7f291ddd';
  c.fillRect(0, 0, apronLength, depth);
  c.save();
  c.beginPath();
  c.rect(border, border, apronLength - 2 * border, depth - 2 * border);
  c.clip();
  const pitch = 3;
  c.strokeStyle = amber;
  c.lineWidth = 0.145;
  c.beginPath();
  for (let x = -depth; x < apronLength + depth; x += pitch)
    for (const side of [-1, 1]) {
      c.moveTo(x, 0);
      c.lineTo(x + side * depth, depth);
    }
  c.stroke();
  c.restore();
  c.fillStyle = white;
  c.fillRect(0, 0, border, depth);
  hatch(c, apronLength, border);
  c.translate(0, depth - border);
  hatch(c, apronLength, border);
  c.translate(0, border - depth);
  rubber(c, apronLength, depth);
}
