import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { DistrictLayout } from '../../../content/districts/types';
import { Rng } from '../../../core/Rng';
import { bone, box, disc, honey } from '../../../render/district/signCanvas';
import { coachLane, runoff, wetTracks } from './roadSignals';
import { l7Mouth } from '../data';
import { l7StreetDamage } from '../layout';

type Ink = CanvasRenderingContext2D;
const faces = ['#62575b', '#766765', '#554e56', '#827470'];
const tar = '#22243a';
const line = '#e6c48c';
const edge = '#2c2d3e';
const both = [-1, 1];
const ramp = { start: 85, end: 290, pitch: 5, north: 2, south: 30, centre: 15 };
const apronMinZ = -15,
  apronMaxZ = 45;
const coatHeight = 0.022;

/** Where the army's plate lies over the shaft of the metro instead of asphalt. */
const plate = { from: l7Mouth.x - 4.2, to: l7Mouth.x + 6, north: 12.76, south: 19.04 };

/** Stitch the real five-metre terraces. Leave the stairwell open in the deck. */
export function roadSkin(height: (x: number, z: number) => number, surfaces: DistrictLayout['surfaces']) {
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const { start, end, pitch, north, south, centre } = ramp;
  const panel = (a: number, b: number, u: number, v: number, ya: number, yb = ya) => {
    const n = pos.length / 3;
    for (const [x, z, y] of [
      [a, u, ya],
      [a, v, ya],
      [b, v, yb],
      [b, u, yb],
    ]) {
      pos.push(x, y, z);
      uv.push((x - start) / (end - start), 1 - (z - apronMinZ) / (apronMaxZ - apronMinZ));
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  let last = 0;
  for (let x = start; x < end; x += pitch) {
    const y = height(x + pitch / 2, centre) + coatHeight;
    if (last && y > last) panel(x, x, north, south, last, y);
    const a = Math.max(x, plate.from),
      b = Math.min(x + pitch, plate.to);
    if (a < b) {
      panel(x, x + pitch, north, plate.north, y);
      panel(x, x + pitch, plate.south, south, y);
      if (x < a) panel(x, a, plate.north, plate.south, y);
      if (b < x + pitch) panel(b, x + pitch, plate.north, plate.south, y);
    } else panel(x, x + pitch, north, south, y);
    last = y;
  }
  // Each verge is already terraced into narrow transverse steps. Use
  // its four corners verbatim so the gutter agrees with planted boots.
  for (const s of surfaces) {
    if (s.surface !== 'tile' || s.height === undefined || s.polygon.length !== 5) continue;
    const [[a, u], , [b, v]] = s.polygon;
    if (a < start || b > end || b - a !== pitch || (u >= north && v <= south)) continue;
    panel(a, b, u, v, s.height + coatHeight);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function cover(c: Ink, x: number, z: number) {
  for (const [i, t] of [edge, '#938475', tar, '#615a5c'].entries()) disc(c, x, z, 0.49 - i * 0.041, t);
  for (let i = -3; i <= 3; i++) {
    const half = Math.sqrt(0.103 - (i * 0.086) ** 2);
    box(c, x - half, z + 0.086 * i, 2 * half, 0.039, edge);
  }
}

function shoulder(c: Ink, start: number, end: number, rng: Rng) {
  box(c, start, 5, end - start, 8, edge);
  for (let x = start; x < end; x++) {
    for (let i = 0; i < 5; i++) {
      const z = 5.56 + i * 1.12;
      box(c, x + 0.018, z, 0.967, 1.08, faces[Math.floor(rng.next() * faces.length)]);
      box(c, x + 0.018, z, 0.967, 0.07, '#b8a59370');
    }
    box(c, x, 5.25, 0.98, 0.28, '#ad9c84');
    box(c, x, 5.23, 0.99, 0.065, '#f1e0bb');
    box(c, x, 4.55, 0.91, 0.112, x % 6 === 0 ? honey : line);
    if (x % 6 === 1) for (let j = 0; j < 9; j++) box(c, x + 0.112 * j, 4.86, 0.067, 0.322, '#171a25');
    if (x % 4 === 0) box(c, x, 0.132, 2.964, 0.09, line);
    if (x % 9 === 1) cover(c, x, 7.36);
  }
}

function scar(c: Ink, x: number, rng: Rng) {
  const spread = 4.4;
  const wash = c.createRadialGradient(x, 0, 1.5, x, 0, spread);
  wash.addColorStop(0, '#1d1521');
  wash.addColorStop(0.59, '#302028cb');
  wash.addColorStop(1, '#36242d00');
  c.fillStyle = wash;
  c.fillRect(x - spread, -spread, spread * 2, spread * 2);
  for (let i = 0; i < 15; i++) {
    c.save();
    c.translate(x, 0);
    c.rotate(i * 2.39);
    let z = 0;
    for (let j = 0; j < 7; j++) {
      const a = rng.next() - 0.5;
      box(c, 1 + j * 0.53, z, 0.68, 0.095 - j * 0.011, '#17141e');
      c.translate(1 + j * 0.53, z);
      c.rotate(a);
      c.translate(-1 - j * 0.53, -z);
      z += a * 0.08;
    }
    c.restore();
  }
}

function chevrons(c: Ink, x: number, tint: string) {
  for (const k of both) {
    c.save();
    c.translate(x, 0);
    c.rotate(k * 0.82);
    box(c, 0, -0.17, 2.31, 0.34, tint);
    c.restore();
  }
}

function scuff(c: Ink, left: number, length: number, width: number, seed: number) {
  const rng = new Rng(seed, 'aggregate');
  for (let i = 0; i < length * 8; i++) {
    const x = left + rng.next() * length,
      z = (rng.next() - 0.5) * 8;
    box(c, x, z, 0.2 + rng.next() * 3.8, 0.019 + rng.next() * 0.11, i % 4 ? '#161c264e' : '#c897685c');
  }
  for (let i = 0; i < length * width * 6; i++) {
    c.fillStyle = i % 3 ? '#1f162355' : '#f6d79443';
    c.fillRect(left + rng.next() * length, (rng.next() - 0.5) * width, 0.045 + rng.next() * 0.16, 0.023 + rng.next() * 0.082);
  }
}

function crosswalk(c: Ink, x: number, width: number) {
  for (let i = -5; i <= 5; i++) box(c, x, i * width * 0.086 - 0.19, 2.48, 0.438, bone);
}

function verge(c: Ink, start: number, end: number, edgeM: number, rng: Rng) {
  box(c, start, edgeM, end - start, 30 - edgeM, edge);
  for (let x = start; x < end; x += 5) {
    for (let i = 0; i < 8; i++) {
      const z = edgeM + i * 2.15;
      const stone = i % 3 ? '#5c5960' : '#635960';
      box(c, x + 0.025, z + 0.06, 4.92, 2.01, stone, 0.088);
      box(c, x + 0.056, z + 0.06, 4.9, 0.13, '#c8af97a0');
      box(c, x + 0.127, z + 0.32, 4.72, 1.63, '#3026366b');
      for (let j = 0; j < 9; j++) box(c, x + 0.299 + j * 0.477, z + 0.58, 0.23, 0.965, edge);
    }
    const size = 1 + rng.next() * 3.5;
    disc(c, x + 2, edgeM + 5 + rng.next() * 6, size, '#23182972');
    for (const z of [edgeM + 0.83, 27.05]) {
      box(c, x, z, 4.88, 0.18, line);
      box(c, x, z - 0.27, 4.92, 0.1, edge);
    }
    if (x % 15 === 0) cover(c, x + 1.6, 25.39);
  }
}

export function approach(c: Ink) {
  const { start, end, north, south, centre } = ramp;
  const width = end - start;
  const rng = new Rng(104, 'raised paving');
  c.scale(c.canvas.width / width, c.canvas.height / (apronMaxZ - apronMinZ));
  c.translate(-start, centre - apronMinZ);
  for (const k of both) {
    c.save();
    c.scale(1, k);
    verge(c, start, end, k > 0 ? south - centre : centre - north, rng);
    c.restore();
  }
  box(c, start, -13, width, 28, tar);
  for (const k of both) {
    c.save();
    c.scale(1, k);
    shoulder(c, start, end, rng);
    for (let x = start; x < end; x += 9) {
      box(c, x, 0.525, 8.94, 3.54, x % 2 ? '#53546666' : '#292e4266');
      for (const z of [1.73, 3.26]) box(c, x, z, 8.98, 0.2, '#14162848');
    }
    c.restore();
  }
  wetTracks(c, start, end);
  for (const [x] of l7StreetDamage) {
    runoff(c, x + 7, -1.95, false);
    runoff(c, x - 5, 2.48, true);
    runoff(c, x + 16, -3.25, true);
  }
  // The relief lane doubles as a foot route. Follow the paired edge studs
  // through the damaged sections, with larger arrows between crossings.
  for (const z of [-2.46, 2.46]) {
    box(c, start, z, width, 0.22, '#1c131c');
    box(c, start, z + 0.04, width, 0.13, honey);
    for (let x = start; x < end; x += 2) {
      box(c, x, z - 0.09, 0.42, 0.36, edge);
      box(c, x + 0.04, z - 0.03, 0.34, 0.22, bone);
    }
  }
  for (const x of [115, 154, 168, 195, 231]) {
    runoff(c, x, 0.7, true);
    c.save();
    c.translate(x, 0);
    c.rotate(Math.PI);
    for (const offset of [0, 1.08, 2.16]) {
      for (const side of both) {
        c.save();
        c.rotate(side * 0.51);
        box(c, offset * 0.87, -offset * side * 0.49, 0.39, side * 1.6, honey);
        c.restore();
      }
    }
    c.restore();
  }
  runoff(c, 270, 1.4, false);
  runoff(c, 97, -1.2, false);
  // Standing bays in the original lay-bys are marked in depot yellow.
  for (const [x, z] of [
    [252, 6],
    [214, 25],
    [176, 6],
    [138, 25],
    [100, 6],
    [275, 12],
  ]) {
    box(c, x - 4.9, z - centre - 2.02, 9.8, 4.04, edge, 0.24);
    for (const k of both) box(c, x - 4.81, z - centre + k * 1.81, 9.62, 0.091, honey);
    for (let j = 0; j < 7; j++) box(c, x - 4.66, z - centre - 1.6 + j * 0.49, 0.56, 0.204, line);
  }
  for (const [x] of l7StreetDamage) {
    scar(c, x, rng);
    for (const k of both) {
      c.save();
      c.translate(x + 5, k * 2.9);
      c.scale(0.69, 0.66);
      chevrons(c, 0, honey);
      c.restore();
    }
  }
  for (const x of [98, 135, 174, 212, 267]) crosswalk(c, x, 9);
  for (const x of [108, 144, 184, 222, 261]) {
    box(c, x - 2, -1.34, 4.63, 2.68, '#247981', 0.18);
    c.save();
    c.translate(x - 1.65, 0);
    c.scale(0.54, 0.56);
    chevrons(c, 0, bone);
    c.restore();
    c.font = '900 1.05px Arial';
    c.fillStyle = bone;
    c.fillText('EVAC', x + 0.82, 0, 2.65);
  }
  scuff(c, start, width, apronMaxZ - apronMinZ, 17);
}

export function corridor(c: Ink, length: number, coach: boolean) {
  const start = -length / 2;
  c.scale(c.canvas.width / length, c.canvas.height / 7);
  c.translate(-start, 3.5);
  box(c, start, -3.5, length, 7, tar);
  for (const k of both) {
    box(c, start, k * 3.23, length, 0.105, line);
    for (let x = start; x < length / 2; x += 4) box(c, x, k * 1.625, 3.96, 0.41, '#201e2a8c');
  }
  for (let x = start; x < length / 2; x += 3.8) box(c, x, -0.054, 1.53, 0.108, bone);
  wetTracks(c, start, -start);
  if (coach) {
    for (const x of [-67, -48, -17, 23, 57]) runoff(c, x, x < -30 ? 2 : -2, true);
    for (const x of [-71, -32, 1, 38, 77]) runoff(c, x, -0.76, false);
    coachLane(c, -66, 85, 7);
    for (const x of [-58, -20, 11, 45, 73]) crosswalk(c, x, 6.35);
    for (const x of [-51, -32, 24, 56]) chevrons(c, x, line);
    box(c, -84.4, -2.81, 18.4, 5.7, '#0d505a', 0.35);
    for (const side of both) {
      for (let i = 0; i < 17; i++) {
        c.save();
        c.translate(-83.9 + i * 1.04, side * 2.05);
        c.rotate(side * 0.55);
        box(c, -0.19, -0.59, 0.38, 1.18, honey);
        c.restore();
      }
    }
    for (const k of both) for (let j = 0; j < 43; j++) box(c, -84.32 + j * 0.37, k * 2.65, 0.21, 0.159, honey);
    // Keep reflected light on the edge so the pickup stencil stays legible.
    runoff(c, -69, 2.4, false);
    box(c, -82.5, -1.16, 13, 2.32, '#102436d4', 0.18);
    c.font = '900 1.92px Arial';
    c.fillStyle = bone;
    c.fillText('BOARDING', -76, 0, 12);
  } else {
    if (length < 55) {
      runoff(c, 0, 1.2, false);
      coachLane(c, start, -start, 7);
      for (let i = 0; i < length / 6; i++) chevrons(c, start + 2 + i * 6, line);
    } else {
      for (let x = start + 5; x < length / 2; x += 14) {
        cover(c, x, 2.1);
        for (let i = 0; i < 8; i++) box(c, x + 0.128 * i, -3.48, 0.06, 0.22, bone);
      }
      for (const x of [-1, 1]) crosswalk(c, x * (length / 2 - 3.63), 6.32);
    }
  }
  scuff(c, start, length, 7, 48);
}
