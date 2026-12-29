import { Color, Vector3 } from 'three';
import { palette as p } from '../../../data/palette';
import { lightPalette } from '../../../data/lights';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { footprint } from '../../../render/LightField';
import type { Lighting } from '../../../render/Lighting';
import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';

const steel = p.navySeam;
const brace = p.hairSilver;
const rim = p.schoolBusYellow;
const enamel = p.tealDark;
const sides = [-1, 1];
const mastHeight = 7.6;
const armReach = 3.8;
const beamHeight = mastHeight + 0.48;
const beamColor = new Color(lightPalette.light_spark).multiplyScalar(0.48);
const halfAngle = 9;
const scanTime = 6.8;
const lightReachM = 36;

function tower(s: Sculpt, x: number, y: number, z: number, low: boolean) {
  const courses = 5;
  s.box(p.sidewalk, [x, y + 0.22, z], [1.68, 0.54, 1.58], low ? 0 : 0.056);
  for (const a of sides) {
    for (const b of sides) {
      const base: Point = [x + a * 0.54, y + 0.49, z + b * 0.54];
      const head: Point = [x + a * 0.35, y + mastHeight, z + b * 0.35];
      s.rod(steel, base, head, 0.118, 0.074, 5);
      s.box(rim, [base[0], y + 0.57, base[2]], [0.311, 0.19, 0.311]);
    }
    for (let i = 0; i < courses; i++) {
      const h = (level: number) => y + 0.52 + ((mastHeight - 0.52) * level) / courses;
      const span = (level: number) => 0.54 - (0.19 * level) / courses;
      const k = i % 2 ? -1 : 1;
      const u = span(i),
        v = span(i + 1);
      const paint = i % 2 ? brace : p.denimStitch;
      s.rod(paint, [x + a * u, h(i), z + k * u], [x + a * v, h(i + 1), z - k * v], 0.051, 0.051, 4);
      s.rod(paint, [x - k * u, h(i), z + a * u], [x + k * v, h(i + 1), z + a * v], 0.051, 0.051, 4);
      if (!low) s.box(steel, [x, y + 0.5 + ((mastHeight - 0.52) * i) / courses, z + a * u], [u * 2, 0.09, 0.092]);
    }
  }
}

/** Tall lattice pylons sit behind the solid shells at the edge of the
 * embankment. The floodlights hang in over the street. */
export function lookout(x: number, base: number, z: number, side: number, low: boolean) {
  const s = new Sculpt();
  tower(s, x, base, z, low);
  const y = base + mastHeight;
  const tip = z + side * armReach;
  s.box(steel, [x, y, z + side * 1.63], [1.31, 0.28, 4.76]);
  s.box(rim, [x, y + 0.063, z + side * 1.63], [1.34, 0.097, 4.81]);
  for (const a of sides) {
    const u = x + a * 0.52;
    s.rod(steel, [u, y - 2.27, z], [u, y, tip - 0.73 * side], 0.085);
    s.rod(brace, [u, y + 1.23, z], [u, y + 0.22, tip], 0.034, 0.034, 5);
    s.box(steel, [u, y + 0.59, z], [0.105, 1.49, 0.114]);
  }
  for (const k of [-1, 0, 1]) {
    const u = x + k * 0.62;
    s.box(p.navy, [u, y + 0.51, tip], [0.61, 0.71, 0.6], low ? 0 : 0.082);
    s.rod(brace, [u, y + 0.48, tip], [u, y + 0.37, tip + side * 0.39], 0.255, 0.32, 10);
    s.rod(p.bandage, [u, y + 0.37, tip + side * 0.39], [u, y + 0.35, tip + side * 0.46], 0.282, 0.262, 10);
  }
  const lamp = new Vector3(x, y + beamHeight - mastHeight, tip + side * 0.46);
  const dir = new Vector3();
  const pool = footprint(
    {
      type: 'point',
      color: 'light_spark',
      intensity: 2.6,
      range: 4.41,
      position: [x, base + 1.54, z],
      direction: [0, -1, 0],
      flicker: 'none',
    },
    base,
  );
  function illuminate(time: number, light: Lighting, focus: { x: number; z: number }) {
    if (Math.abs(x - focus.x) > lightReachM || Math.abs(z - focus.z) > lightReachM) return;
    const phase = (time * 2 * Math.PI) / scanTime + x;
    pool.x = x + 7.61 * Math.sin(phase);
    pool.z = tip + side * (8.97 + 1.79 * Math.cos(2 * phase));
    dir.set(pool.x, base + 0.1, pool.z).sub(lamp);
    light.practicalEffects.pushBeam(lamp, dir, dir.length(), 2 * halfAngle, beamColor);
    light.field.push(pool);
  }
  return { s, illuminate };
}

export function marker(c: CanvasRenderingContext2D, label: string, code: string, evac = false) {
  const { width: w, height: h } = c.canvas;
  c.scale(w / 960, h / 156);
  box(c, 0, 0, 960, 156, evac ? honey : sea);
  const ink = evac ? steel : bone;
  box(c, 8, 7, 944, 142, ink, 15);
  box(c, 13, 12, 934, 132, evac ? honey : sea, 11);
  disc(c, 84, 78, 56, evac ? steel : honey);
  c.fillStyle = evac ? honey : sea;
  c.font = '900 72px Arial';
  c.fillText(code, 84, 80, 85);
  c.fillStyle = ink;
  c.font = '900 88px Arial';
  c.fillText(label, 536, 81, 708);
  for (const x of [25, 935]) for (const y of [26, 130]) disc(c, x, y, 4.5, ink);
}

/** Cantilevered roof above the waiting side of the stop. Leave air
 * over the actual bus and both door animations. */
export function shelter(low: boolean) {
  const s = new Sculpt();
  for (const x of [-5, 0, 5]) {
    s.box(p.sidewalk, [x, 0.14, -1], [0.55, 0.28, 0.61], 0.04);
    s.box(steel, [x, 2.1, -1], [0.22, 4.21, 0.24]);
    for (const y of [0.51, 1.02, 1.53]) s.box(rim, [x, y, -1], [0.23, 0.166, 0.25]);
    s.rod(steel, [x, 2.48, -1], [x, 4.12, 1.45], 0.11, 0.072, 5);
    s.box(steel, [x, 4.17, 0], [0.22, 0.19, 3.8]);
  }
  s.box(enamel, [0, 4.34, 0], [11.79, 0.24, 3.78], low ? 0 : 0.09);
  for (let i = -16; i <= 16; i++) s.box(p.navy, [i * 0.352, 4.47, 0], [0.093, 0.1, 3.78]);
  for (const k of sides) {
    s.box(rim, [0, 4.34, k * 1.91], [11.86, 0.19, 0.149]);
    s.box(steel, [k * 2.52, 4.08, 0.29], [3.59, 0.18, 0.39]);
    s.box(p.bandage, [k * 2.52, 3.97, 0.29], [3.36, 0.096, 0.27]);
  }
  s.box(steel, [0, 4.87, 1.84], [6.02, 1.03, 0.22], 0.04);
  return s;
}

/** One barricade panel remains wedged in the rubble. Keep both
 * splayed feet within the existing pile, clear of the rescue lane. */
export function brokenGate(low: boolean, base: number, lean: number) {
  const gate = new Sculpt();
  const top = (u: number) => base + 1.24 + lean * u;
  const span = 1.37;
  const lampRadius = 0.146;
  for (const k of sides) {
    const x = k * 1.06;
    for (const j of sides) gate.rod(steel, [x, base + 0.09, j * 0.44], [x, top(x), 0], 0.08, 0.061, 5);
    gate.box(steel, [x, top(x) + 0.16, 0], [0.37, 0.36, 0.22], low ? 0 : 0.04);
    gate.rod(p.orange, [x, top(x) + 0.31, 0], [x, top(x) + 0.55, 0], lampRadius, 0.107, 9);
    gate.rod(p.windowGlow, [x, top(x) + 0.4, 0], [x, top(x) + 0.46, 0], lampRadius, lampRadius, 9);
  }
  for (const inset of [0, 0.46]) {
    const y = (u: number) => top(u) - inset;
    gate.rod(steel, [-span, y(-span), 0], [span, y(span), 0], 0.196, 0.196, 4);
    const count = 10;
    for (let i = 0; i < count; i++) {
      const x = -span + (i * 2 * span) / count;
      const end = x + (2 * span) / count;
      gate.rod(i % 2 ? p.bandage : p.orange, [x, y(x), 0.058], [end, y(end), 0.058], 0.172, 0.172, 4);
    }
  }
  return gate;
}

/** Service annex over the existing row-end masonry, 3.48 m wide and 10 m deep. */
export function serviceAnnex(low: boolean) {
  const s = new Sculpt();
  s.box(steel, [0, 3.06, 0], [3.5, 0.13, 10.02]);
  for (const side of sides) {
    s.box(brace, [side * 1.7, 3.17, 0], [0.09, 0.14, 10]);
    s.box(brace, [0, 3.17, side * 4.93], [3.4, 0.14, 0.1]);
  }
  for (let z = -4; z <= 4; z++) {
    s.box(p.tealDark, [0, 3.14, z], [3.32, 0.045, 0.05]);
    if (z % 2 === 0) s.box(steel, [1.745, 1.5, z], [0.06, 3, 0.12]);
  }
  for (const z of [-2.5, 2.5]) {
    s.box(brace, [0, 3.31, z], [1.66, 0.38, 1.68], low ? 0 : 0.04);
    s.box(steel, [0, 3.51, z], [1.44, 0.04, 1.46]);
    for (let i = -3; i <= 3; i++) s.box(brace, [0, 3.55, z + i * 0.2], [1.4, 0.05, 0.07]);
  }
  s.box(enamel, [0, 1.23, 5.02], [2.4, 2.46, 0.06]);
  s.box(rim, [0, 2.52, 5.04], [2.62, 0.14, 0.14]);
  for (let i = 1; i < 10; i++) s.box(steel, [0, i * 0.24, 5.06], [2.36, 0.03, 0.03]);
  return s;
}
