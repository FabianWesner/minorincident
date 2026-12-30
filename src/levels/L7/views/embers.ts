import { Rng } from '../../../core/Rng';
import { palette as p } from '../../../data/palette';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { bone, box, honey } from '../../../render/district/signCanvas';

type Ink = CanvasRenderingContext2D;
type Height = (x: number, z: number) => number;
const ash = [p.hairBrown, p.brick, p.hairSilver, p.hairAuburn, p.shoeLight, p.woodWarm];
const lining = [p.plaidRed, p.navy, p.bandage];
const spillSize = { low: 25, high: 51 };
const gutterHeight = 0.064;

/** Shattered masonry scatters out from the burnt footprint. The last
 * fragments sit flush against the pavement where the player can tread. */
export function fall(x: number, z: number, height: Height, low: boolean) {
  const rubble = new Sculpt(),
    rng = new Rng(Math.trunc(41 * x + 73 * z), 'spall');
  const cover = low ? spillSize.low : spillSize.high;
  for (let i = 0; i < cover; i++) {
    const r = (i + 0.5) / cover,
      angle = i * 2.39;
    const px = x + r * 3.97 * Math.cos(angle),
      pz = z + r * 2.26 * Math.sin(angle);
    const y = height(px, pz);
    const h = (0.13 + rng.next() * 0.13) * (1 - r) + 0.017;
    const size = 0.21 + rng.next() * 0.33 * (1 - r);
    rubble.box(ash[i % ash.length], [px, y + h * 0.45, pz], [size, h, size * 0.57], 0, angle);
  }
  for (const a of [-1, 1]) {
    let start: Point = [x, height(x, z), z + a * 0.31];
    for (let i = 1; i <= 5; i++) {
      const end: Point = [
        x + a * i * 0.37,
        height(x + a * i * 0.37, z) + 0.065 + 0.18 * Math.sin(i * 0.65),
        z + a * 0.3 + 0.16 * Math.cos(i),
      ];
      rubble.rod(p.navySeam, start, end, 0.035, 0.03, 5);
      start = end;
    }
  }
  return rubble;
}

/** Low personal effects and loose tickets near the queue and both failed
 * checkpoints. Leave the coach's centreline and the crossing unobstructed. */
export function lostProperty(x: number, z: number, low: boolean) {
  const s = new Sculpt(),
    rng = new Rng(Math.trunc(x * 13 + z * 9), 'queue');
  for (let i = 0; i < 3; i++) {
    const a = 2.39 * i,
      px = x + Math.sin(a),
      pz = z + 0.67 * Math.cos(a);
    s.box(lining[i], [px, 0.146, pz], [0.74, 0.19, 0.5], low ? 0.033 : 0.076, a);
    for (const k of [-1, 1])
      s.box(p.leatherEdge, [px + 0.192 * k * Math.cos(a), 0.24, pz - 0.192 * k * Math.sin(a)], [0.051, 0.019, 0.42], 0, a);
    s.box(p.hairSilver, [px, 0.255, pz], [0.161, 0.031, 0.051], 0, a);
  }
  for (let i = 0; i < 16; i++) {
    const px = x + 5 * (rng.next() - 0.5),
      pz = z + 3 * (rng.next() - 0.5),
      a = rng.next() * Math.PI;
    s.box(i % 3 ? p.canvasTan : p.bandage, [px, gutterHeight + 0.017, pz], [0.19, 0.011, 0.261], 0, a);
    if (!low) s.box(p.navySeam, [px, gutterHeight + 0.024, pz], [0.127, 0.006, 0.025], 0, a);
  }
  return s;
}

/** Fades what is painted so far: from nothing at the first stop to all of it at the last. */
function clear(c: Ink, to: [number, number], stops: [number, number][]) {
  const fade = c.createLinearGradient(0, 0, ...to);
  for (const [at, alpha] of stops) fade.addColorStop(at, `rgba(0,0,0,${alpha})`);
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = fade;
  c.fillRect(0, 0, 200, 48);
  c.globalCompositeOperation = 'source-over';
}

/** Looking beyond the edge blocks, a dark waterfront and the burning
 * streets behind it. The backdrop stays outside the playable boundary. `street`: it stands before the drawn sky of the street
 * views, so its own sky clears upwards and its ends to the side. */
export function fireSky(c: Ink, street = false) {
  const rng = new Rng(8, 'windows');
  c.scale(c.canvas.width / 200, c.canvas.height / 48);
  const air = c.createLinearGradient(0, 0, 0, 48);
  air.addColorStop(0, '#1a1b37');
  air.addColorStop(0.58, '#574368');
  air.addColorStop(0.88, '#bd4935');
  air.addColorStop(1, honey);
  c.fillStyle = air;
  c.fillRect(0, 0, 200, 48);
  for (let i = 0; i < 23; i++) {
    const x = rng.next() * 200,
      y = 36 + rng.next() * 12,
      r = 8 + rng.next() * 22;
    const flare = c.createRadialGradient(x, y, 0, x, y, r);
    flare.addColorStop(0, '#ffe997');
    flare.addColorStop(0.35, '#f34926aa');
    flare.addColorStop(1, '#be3d3c00');
    c.fillStyle = flare;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  if (street) clear(c, [0, 48], [[0.1, 1], [0.7, 0]]);
  for (let layer = 0; layer < 3; layer++) {
    const wall = ['#43263c', '#2b1d32', '#19172d'][layer];
    let x = -2;
    while (x < 200) {
      const w = 4 + 6 * rng.next(),
        h = 8 + 22 * rng.next() - 3.3 * layer;
      const roof = 48 - h;
      box(c, x, roof, w, h, wall);
      box(c, x + 0.6, roof - 1, w * 0.38, 1.1, wall);
      if (rng.next() < 0.39) {
        box(c, x + 2, roof - 5, 0.198, 5, wall);
        box(c, x + 1.93, roof - 5, 0.36, 0.25, bone);
        box(c, x + 1.14, roof - 3.8, 1.9, 0.12, wall);
      }
      for (let j = roof + 0.73; j < 47; j += 1.47)
        for (let k = x + 0.38; k < x + w - 0.51; k += 1.08) {
          const lit = rng.next();
          if (lit < 0.6) continue;
          box(c, k, j, 0.64, 0.92, lit > 0.96 ? honey : lit > 0.89 ? '#e3522c' : '#593245');
        }
      x += w - 0.093;
    }
  }
  if (street) clear(c, [200, 0], [[0, 1], [0.08, 0], [0.92, 0], [1, 1]]);
}
