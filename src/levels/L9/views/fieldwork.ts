import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import { crossing } from '../../../content/districts/crossing';
import { Sculpt } from '../../../render/props/Sculpt';
import { stalks } from './harvest';
type Brush = CanvasRenderingContext2D;
type Plot = [number, number, number, number];
const tileM = 38;
const sheetHeight = 0.013;
const dry: Plot = [-460, -170, 470, 110];
const green: Plot[] = [
  [-600, -400, 508, -170],
  [-600, 110, 508, 400],
  [-600, -170, -460, 110],
  [470, -170, 508, 110],
  [524, -400, 600, 400],
  [508, -400, 524, -90],
  [508, 90, 524, 400],
];

/** One continuous UV grid. Leave the full cut through the gorge exposed. */
export function land(pan: boolean) {
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (const [x0, z0, x1, z1] of pan ? [dry] : green) {
    const first = pos.length / 3;
    for (const z of [z0, z1])
      for (const x of [x0, x1]) {
        pos.push(x, sheetHeight, z);
        uv.push((x + z * 0.12) / tileM, (-z + x * 0.12) / tileM);
      }
    indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function furrows(c: Brush, pan: boolean) {
  const size = 1024,
    rand = new Rng(512, pan ? 'clay' : 'rye');
  c.scale(c.canvas.width / size, c.canvas.height / size);
  c.fillStyle = pan ? '#966750' : '#546334';
  c.fillRect(0, 0, size, size);
  // Overlapping windrows with shadows at each rolled edge.
  for (let i = 0; i < 32; i++) {
    const y = i * 32;
    const g = c.createLinearGradient(0, y, 0, y + 32);
    g.addColorStop(0, '#26213f00');
    g.addColorStop(0.24, pan ? '#39213654' : '#251f3664');
    g.addColorStop(0.62, pan ? '#ffe39e18' : '#eec36919');
    g.addColorStop(1, '#ffee9500');
    c.fillStyle = g;
    c.fillRect(0, y, size, 32);
  }
  // Harvested strips sweep across the beams even when driving off the road.
  if (!pan) {
    const rowPitch = size / 8;
    for (let x = 0; x < size; x += rowPitch) {
      const row = c.createLinearGradient(x, 0, x + rowPitch, 0);
      row.addColorStop(0, '#231637a2');
      row.addColorStop(0.16, '#6d49325a');
      row.addColorStop(0.23, '#ffc353bc');
      row.addColorStop(0.61, '#d280315c');
      row.addColorStop(1, '#231637a2');
      c.fillStyle = row;
      c.fillRect(x, 0, rowPitch, size);
    }
  }
  // Broad swirls interrupt the mechanical rows in the foreground beams.
  for (let j = 0; j < 21; j++) {
    const x = rand.next() * size,
      y = rand.next() * size,
      radius = 65 + rand.next() * 173;
    for (const u of [x, x + (x > 512 ? -size : size)])
      for (const v of [y, y + (y > 512 ? -size : size)]) {
        const wash = c.createRadialGradient(u, v, 0, u, v, radius);
        wash.addColorStop(0, ['#33273792', '#dfae5870', '#8c45388a'][j % 3]);
        wash.addColorStop(1, '#97744800');
        c.fillStyle = wash;
        c.fillRect(u - radius, v - radius, radius * 2, radius * 2);
      }
  }
  for (let i = 0; i < 1600; i++) {
    const x = rand.next() * size,
      y = rand.next() * size;
    const r = 2 + rand.next() ** 4 * 93;
    for (const u of [x, x + (x > 512 ? -size : size)])
      for (const v of [y, y + (y > 512 ? -size : size)]) {
        if (u < -r || u > size + r || v < -r || v > size + r) continue;
        c.beginPath();
        c.ellipse(u, v, r, r * (pan ? 0.49 : 0.24), Math.sin(y * 0.012) * 0.4, 0, Math.PI * 2);
        c.fillStyle = ['#34243631', '#a55e3542', '#ffdd8a23', '#45393630', '#95b45b22'][i % 5];
        c.fill();
      }
  }
  if (!pan) {
    // Muddy rims around the low spots. Keep the sky reflection broken
    // and narrow so it cannot read as a painted strip in the beams.
    const water = new Rng(839, 'standing water');
    for (const [x, y, width, angle] of [
      [121, 352, 62, -0.31],
      [524, 714, 109, 0.18],
      [811, 162, 46, 0.46],
    ]) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.scale(width, width * 0.47);
      c.beginPath();
      for (let i = 0; i < 36; i++) {
        const a = (i * Math.PI) / 18;
        const r = 0.83 + water.next() * 0.21 + Math.sin(3 * a) * 0.13;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      const depth = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      depth.addColorStop(0, '#81929bb8');
      depth.addColorStop(0.64, '#51637bbd');
      depth.addColorStop(0.88, '#302439a3');
      depth.addColorStop(1, '#4e382967');
      c.fillStyle = depth;
      c.fill();
      c.clip();
      for (let i = 0; i < 21; i++) {
        c.fillStyle = i % 4 ? '#aca9aa52' : '#f5bc7b96';
        c.fillRect(water.next() * 1.6 - 0.96, water.next() * 1.42 - 0.71, water.next() * 0.36 + 0.05, 0.036);
      }
      c.restore();
    }
  }
  // Twin sets of harvester treads caught in the headlamps.
  const wear = new Rng(594, 'harvest tracks');
  const treadPitch = size / 128;
  for (const centre of [231, 739]) {
    for (let z = 0; z < size; z += treadPitch) {
      const curve = 42 * Math.sin((z * 2 * Math.PI) / size);
      for (const wheel of [-1, 1]) {
        const x = centre + curve + wheel * 34;
        c.fillStyle = '#24193449';
        c.fillRect(x - 8, z, 16, treadPitch);
        if (wear.next() < 0.22) continue;
        c.fillStyle = '#20182c73';
        for (const half of [-1, 1]) {
          c.beginPath();
          c.moveTo(x, z);
          c.lineTo(x + half * (5 + wear.next() * 6), z + 4);
          c.lineTo(x + half * 7, z + 7);
          c.lineTo(x, z + 3);
          c.fill();
        }
      }
    }
  }
  for (let i = 0; i < (pan ? 24600 : 3800); i++) {
    const x = rand.next() * size,
      y = rand.next() * size,
      r = rand.next() ** 4 * 7 + 0.7;
    c.fillStyle = i % 3 ? '#3e2d337b' : '#f6e1aa8c';
    c.fillRect(x, y, r, 1.3);
    if (!(i % 11)) {
      c.fillStyle = pan ? '#c4845c' : '#b1ac59';
      c.fillRect(x, y - 2, r, 1.8);
    }
  }
}

/** Low seed heads are passable. All vertical silhouettes stay on the
 * planted margins and alternate ground lines, clear of the actual road. */
export function margins(low: boolean, station?: { x: number; z: number }) {
  const rand = new Rng(61, 'windrows');
  const sections: Sculpt[] = [];
  for (const route of crossing.routes) {
    const dry = route.id === 'dry-shortcut';
    for (const [j, a] of route.detour.slice(0, -1).entries()) {
      const b = route.detour[j + 1];
      if (route.id !== 'road' && (j === 0 || j === route.detour.length - 2)) continue;
      const field = route.id === 'road' && j > 0 && j < route.detour.length - 2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / len,
        uz = (b[1] - a[1]) / len;
      for (let base = 0; base < len; base += 74) {
        const s = new Sculpt(5);
        let planted = false;
        if (field) {
          for (let at = base + 5; at < Math.min(base + 74, len - 4); at += 9) {
            const index = Math.floor(at / 9);
            const side = index % 2 ? 1 : -1;
            const x = a[0] + ux * at - uz * side * 8;
            const z = a[1] + uz * at + ux * side * 8;
            if (station && Math.hypot(x - station.x, z - station.z) < 9) continue;
            stalks(s, x, z, -Math.atan2(uz, ux), side, index);
          }
        }
        for (let i = base; i < Math.min(base + 74, len); i += 1.03) {
          const side = rand.next() > 0.5 ? 1 : -1;
          const o = side * (4 + rand.next() * 12);
          const x = a[0] + i * ux - uz * o,
            z = a[1] + i * uz + ux * o;
          if (x > 443 || Math.abs(x - 380) < 4) continue;
          const drift = 1 + Math.sin(i * 0.22) * 0.35;
          const size = drift * (rand.next() * 0.28 + 0.15);
          // Leave the forecourt clear, including the corners of its rotated pad.
          if (station && Math.hypot(x - station.x, z - station.z) < 8) continue;
          planted = true;
          const ink = dry ? '#d7974e' : i % 3 < 1 ? '#bcc252' : '#879545';
          for (let k = 0; k < (low ? 3 : 6); k++) {
            const u = x + Math.sin(k * 4) * size,
              v = z + Math.cos(k * 4) * size;
            const y = size * (1 + Math.sin(k * 2) * 0.34);
            s.sheet(
              ink,
              [
                [
                  [u - 0.08, 0, v - 0.04],
                  [u + 0.08, 0, v + 0.04],
                ],
                [
                  [u + 0.17, y, v + 0.21],
                  [u + 0.18, y, v + 0.22],
                ],
              ],
              [0.39, 1.38],
            );
            s.sheet(
              ink,
              [
                [
                  [u + 0.08, 0, v + 0.04],
                  [u - 0.08, 0, v - 0.04],
                ],
                [
                  [u + 0.18, y, v + 0.22],
                  [u + 0.17, y, v + 0.21],
                ],
              ],
              [0.48, 1.12],
            );
          }
          if (i % (field ? 18 : 6) < 1) {
            const bloom = dry ? '#dc7a3a' : i % 12 < 1 ? '#fff0c1' : '#f9b144';
            for (let j = 0; j < (low ? 2 : 5); j++) {
              const u = x + Math.sin(j * 3.7) * 0.38,
                v = z + Math.cos(j * 2.7) * 0.38;
              const h = size * (1 + 0.37 * Math.sin(j));
              s.rod('#af984d', [u, 0, v], [u + 0.09, h, v + 0.04], 0.029, 0.014, 4);
              s.egg(bloom, [u + 0.09, h, v + 0.04], [0.088, 0.058, 0.081], 5);
            }
          }
        }
        if (planted) sections.push(s);
      }
    }
  }
  return sections;
}
