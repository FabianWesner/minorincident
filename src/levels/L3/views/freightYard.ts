import { powerLine } from '../responsePosts';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

// Span between the two approach fences, centred below the raised highway.
export const freight = { x: 173.5, width: 76, depth: 20.86, bed: 0.059 };
type Brush = CanvasRenderingContext2D;

// Existing line south of the ramp. The railhead meets the train wheels
// 89 mm above the layout datum. The raised ends stop inside the fenced yard.
export const spur = { x: 175, z: 17, length: 42, bed: 0.044, width: 4.86 };

export function ballast(c: Brush) {
  const rand = new Rng(320, 'ballast');
  const { width, height } = c.canvas;
  const { asphalt, silver, hairChestnut, uiDark, khakiSeam } = palette;
  c.fillStyle = asphalt;
  c.fillRect(0, 0, width, height);
  const gravel = [silver, hairChestnut, uiDark, khakiSeam];
  c.globalAlpha = 0.43;
  for (let i = 0; i < width * 29; i++) {
    c.fillStyle = gravel[i % gravel.length];
    c.fillRect(rand.next() * width, rand.next() * height, 2 + rand.next() * 6, 1 + rand.next() * 4);
  }
  c.globalAlpha = 1;
  const shadow = c.createLinearGradient(0, 0, 0, height);
  for (const centre of [0.246, 0.754]) {
    shadow.addColorStop(centre - 0.11, uiDark + '00');
    shadow.addColorStop(centre, uiDark + 'ce');
    shadow.addColorStop(centre + 0.11, uiDark + '00');
  }
  c.fillStyle = shadow;
  c.fillRect(0, 0, width, height);
}

export function siding() {
  const s = new Sculpt();
  const { silver, leatherShadow, schoolBusYellow, uiDark } = palette;
  const halfGauge = 1.234;
  const ties = 49;
  for (let i = 0; i < ties; i++) {
    const x = ((i + 0.5) / ties - 0.5) * spur.length;
    s.box(leatherShadow, [x, 0.053, 0], [0.26, 0.032, 3.437]);
  }
  for (const k of [-1, 1]) {
    s.box(silver, [0, 0.08, k * halfGauge], [spur.length, 0.028, 0.145]);
    s.box(uiDark, [0, 0.065, k * halfGauge], [spur.length, 0.021, 0.235]);
    const end = k * (spur.length / 2 - 0.35);
    s.box(schoolBusYellow, [end, 0.326, 0], [0.274, 0.246, 3.04]);
    for (const side of [-1, 1]) {
      s.box(uiDark, [end, 0.204, side * halfGauge], [0.441, 0.287, 0.312]);
    }
  }
  return s;
}

// Truck stalls on either side of the ramp. The outer track runs under
// the abandoned pickup. Keep the verge beneath the trees in rough gravel.
function truckStalls(c: Brush) {
  const scale = 50;
  const depth = 4.9;
  const pitch = 3.2;
  for (const side of [-1, 1]) {
    c.save();
    c.scale(scale, scale);
    c.translate(10, side * 4.65);
    c.scale(1, side);
    c.fillStyle = palette.uiDark + 'aa';
    c.fillRect(0, 0, pitch * 8, depth);
    for (let bay = 0; bay < 8; bay++) {
      const centre = pitch * (bay + 0.5);
      c.fillStyle = palette.picketWhite + 'ac';
      c.fillRect(bay * pitch, 0, 0.088, depth);
      c.fillRect(bay * pitch, 0, pitch, 0.087);
      if (bay === 3 || bay === 4) continue;
      c.fillStyle = palette.schoolBusYellow;
      c.fillRect(centre - 0.96, depth - 0.49, 1.92, 0.16);
      c.font = '900 0.73px Arial';
      c.textAlign = 'center';
      c.save();
      c.translate(centre, 0.96);
      c.scale(1, side);
      c.fillText(String(bay + (side > 0 ? 11 : 21)), 0, 0);
      c.restore();
    }
    const verge = c.createRadialGradient(12, 3.4, 0, 12, 3.4, 4.9);
    verge.addColorStop(0, palette.uiDark);
    verge.addColorStop(0.55, palette.foliageDark + 'db');
    verge.addColorStop(1, palette.grass + '00');
    c.fillStyle = verge;
    c.fillRect(7, -1.5, 10, 7);
    c.restore();
  }
}

export function freightBed(c: Brush) {
  const rand = new Rng(320, 'freight');
  const w = freight.width * 50,
    d = freight.depth * 50;
  c.scale(c.canvas.width / w, c.canvas.height / d);
  c.fillStyle = '#68564e';
  c.fillRect(0, 0, w, d);
  // Soot on the crushed gravel, broken by the angular shadows of the piers.
  for (let i = 0; i < 420; i++) {
    const x = rand.next() * w,
      y = rand.next() * d;
    const stain = c.createRadialGradient(x, y, 0, x, y, 43 + rand.next() * 182);
    stain.addColorStop(0, i % 3 ? '#3d443d9a' : '#ab765e84');
    stain.addColorStop(1, '#77634400');
    c.fillStyle = stain;
    c.fillRect(x - 225, y - 225, 450, 450);
  }
  c.save();
  c.translate(w / 2, d / 2);
  truckStalls(c);
  // Short service lane under the span, with rippled tyres and a cross-hatched end.
  c.fillStyle = '#353645';
  c.fillRect(-168, -d / 2, 336, d);
  for (const side of [-1, 1]) {
    c.fillStyle = '#e7d0ac';
    c.fillRect(side * 153 - 2, -d / 2, 4, d);
    c.fillStyle = '#e5a645';
    c.fillRect(side * 6 - 2, -d / 2, 4, d);
    for (let i = 0; i < 10; i++) {
      c.fillStyle = '#9e8e75';
      c.fillRect(side * 182 - 12, -d / 2 + (i * d) / 10, 24, d / 10 - 3);
      c.fillStyle = '#e8a13999';
      c.fillRect(side * 208 - 10, -d / 2 + (i * d) / 10, 20, d / 20);
    }
    for (const x of [44, 119]) {
      c.fillStyle = '#1414286a';
      for (let i = 0; i < 123; i++) c.fillRect(x * side - 7 + Math.sin(i * 0.04) * 8, i * 8 - d / 2, 14, 6);
    }
  }
  c.restore();
  for (let i = 0; i < 48000; i++) {
    c.fillStyle = i % 3 ? '#1f1b2936' : '#ffce8a2b';
    c.fillRect(rand.next() * w, rand.next() * d, 2 + rand.next() * 6, 1 + rand.next() * 5);
  }
}

/** Bolt-on service gantry below the 5.2 m deck, power conduits, corner
 * reflectors and maintenance walk on the two existing pier lines. */
export function spanTruss(low: boolean) {
  const s = new Sculpt(low ? 5 : 8);
  const girder = '#5c5859',
    rust = '#ad5936';
  const half = 6;
  const { silver, schoolBusYellow, navy } = palette;
  for (const side of [-1, 1]) {
    const z = side * 2.35;
    for (const y of [4.23, 5.12]) {
      s.box(girder, [0, y, z], [2 * half, 0.154, 0.26]);
      s.box(rust, [0, y + 0.078, z], [2 * half, 0.045, 0.29]);
    }
    for (let i = -half; i < half; i++) {
      const left = i % 2 === 0;
      s.rod(girder, [i, left ? 4.25 : 5.12, z], [i + 1, left ? 5.12 : 4.25, z], 0.112, 0.112, 5);
      if (!low) s.box(silver, [i, 4.23, z + side * 0.15], [0.174, 0.16, 0.044]);
    }
    const footX = side * 4.85;
    s.box(girder, [footX, 2.1, 0], [0.88, 4.2, 4.91]);
    s.box('#907361', [footX, 0.35, 0], [1.36, 0.7, 5.58]);
    for (const y of [0.83, 1.42, 2.01, 2.6]) {
      s.box(navy, [footX, y, 0], [0.92, 0.58, 4.96]);
      s.box(schoolBusYellow, [footX, y, 0], [0.941, 0.242, 4.99]);
    }
    s.box(girder, [footX, 4, 0], [1.45, 0.39, 5.16]);
    for (const y of [4.44, 4.78]) s.rod(rust, [-half, y, z - side * 0.34], [half, y, z - side * 0.34], 0.113);
    for (const x of [-1.57, 1.57]) s.box(schoolBusYellow, [x, 4.088, z], [0.64, 0.102, 0.35]);
  }
  return s;
}

/** Use the three outgoing ferrules and the opposite crossarms on the
 * registered timber poles. Local X runs along the fence. */
export function serviceCables(low: boolean) {
  const { interval, spans, base } = powerLine;
  const s = new Sculpt(5);
  const steps = low ? 6 : 12;
  const ferrule = 2.32,
    arm = 0.71;
  for (let span = 0; span < spans; span++) {
    for (const [a, b, offset, sag] of [
      [6.28, 6.93, 0.2, 0.74],
      [5.68, 6.31, 0.12, 0.85],
      [5.22, 5.88, -0.34, 0.99],
    ]) {
      const point = (t: number): [number, number, number] => [
        span * interval + ferrule + (interval - ferrule - arm) * t,
        base + a + (b - a) * t - 4 * t * (1 - t) * sag,
        offset + (0.12 - offset) * t,
      ];
      for (let j = 0; j < steps; j++) s.rod(palette.uiDark, point(j / steps), point((j + 1) / steps), 0.027, 0.027, 4);
    }
  }
  return s;
}
