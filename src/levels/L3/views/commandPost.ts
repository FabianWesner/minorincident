import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { palette } from '../../../data/palette';

const canvas = '#184b86';
const canvasEdge = '#102f5b';
const ochre = '#ffb737';
const pillar = '#a5b1b8';
const cream = '#fff2ca';
const ribCount = 4;
const halfSpan = 2.45;
const halfDepth = 1.64;
const shoulder = 2.43;
const rise = 0.974;
const ribPitch = (halfSpan * 2) / ribCount;
// x -135.15 (was -136.45): PO 12-17 "L3 first checkpoint. One of the pavilion's posts is right at my checkpoint" -- the
// north-west post stood 0.4 m from the armory ring (l3-armory, -139.2/-8.4); now 1.6 m (tests/levels/objective-rings.test.ts).
export const commandPost = { x: -135.15, z: -9.75, front: halfDepth, signY: shoulder - 0.14 };
/** The pavilion's four corner posts (world x/z): render-only, so the objective-ring test checks them explicitly. */
export const commandPostPosts: readonly (readonly [number, number])[] = [-1, 1].flatMap(k =>
  [-1, 1].map(sign => [commandPost.x + k * halfSpan, commandPost.z + sign * halfDepth] as const),
);

function arch(x: number, t: number, sag = 0): Point {
  const angle = Math.PI * t;
  return [x, shoulder + rise * Math.sin(angle) - sag, halfDepth * Math.cos(angle)];
}

function roof(s: Sculpt, low: boolean) {
  const steps = low ? 10 : 18;
  for (let bay = 0; bay < ribCount; bay++) {
    const start = bay * ribPitch - halfSpan;
    const rows: Point[][] = [];
    const shades: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const row: Point[] = [];
      for (let j = 0; j <= 4; j++) {
        const u = j / 4;
        const sag = 0.086 * Math.sin(Math.PI * u) * Math.sin(Math.PI * t);
        row.push(arch(start + ribPitch * u, t, sag));
      }
      rows.push(row);
      shades.push(0.74 + 0.43 * Math.sin(Math.PI * t));
    }
    s.sheet(canvas, rows, shades);
    s.sheet(
      canvasEdge,
      rows.map(row => row.reverse()),
      shades,
    );
  }
  for (let i = 0; i <= ribCount; i++) {
    const x = i * ribPitch - halfSpan;
    const end = i === 0 || i === ribCount;
    for (let j = 1; j <= steps; j++) s.rod(end ? ochre : canvasEdge, arch(x, (j - 1) / steps), arch(x, j / steps), end ? 0.057 : 0.031);
    if (!end) continue;
    const edge = Array.from({ length: steps + 1 }, (_, j) => arch(x, j / steps));
    const hem = edge.map<Point>(([u, , z]) => [u, shoulder - 0.24, z]);
    s.sheet(canvas, [edge, hem], [1, 0.78]);
    s.sheet(canvas, [edge.reverse(), hem.reverse()], [1, 0.78]);
    const side = Math.sign(x);
    const seal = (distance: number): Point => [x + side * distance, shoulder + 0.305, 0];
    s.rod(ochre, seal(0), seal(0.026), 0.402, 0.402, steps);
    s.rod(canvasEdge, seal(0.026), seal(0.039), 0.349, 0.349, steps);
    for (let j = 0; j < 5; j++) {
      const angle = j * Math.PI * 0.4;
      s.rod(cream, seal(0.049), [x + side * 0.049, shoulder + 0.305 + 0.31 * Math.cos(angle), 0.31 * Math.sin(angle)], 0.123, 0.009, 5);
    }
    for (const sign of [-1, 1])
      for (const y of [0.127, 0.237]) {
        s.box(ochre, [x + side * 0.019, shoulder + y, sign * 0.914], [0.044, 0.059, 0.794]);
      }
  }
}

/** A barrel-vault field shelter. The front stays open for the desk and
 * the rolled sides leave both lanes and the sandbag line visible. */
export function assemblyTent(low: boolean) {
  const s = new Sculpt(low ? 5 : 8);
  roof(s, low);
  for (const k of [-1, 1]) {
    const x = k * halfSpan;
    const z = k * halfDepth;
    for (const sign of [-1, 1]) {
      const post = sign * halfDepth;
      s.rod(pillar, [x, 0.07, post], [x, shoulder, post], 0.052);
      s.rod(canvasEdge, [x, 0.07, post], [x, 0.161, post], 0.073);
      s.box(canvasEdge, [x, 0.079, post], [0.301, 0.094, 0.226], 0.03);
      s.rod(pillar, [x, 1.737, post], [x * 0.77, shoulder, post], 0.027);
      s.rod(canvasEdge, [x, 0.146, post], [x, 2.11, post], 0.132);
      for (const at of [0.768, 1.691]) s.rod(ochre, [x, at, post], [x, at + 0.078, post], 0.142);
    }
    s.rod(canvas, [x, 2.169, -halfDepth], [x, 2.169, halfDepth], 0.117);
    for (const d of [-0.994, 0.994]) s.rod(pillar, [x, 2.169, d], [x, 2.169, d + 0.107], 0.134);
    s.box(canvasEdge, [0, commandPost.signY, z], [2 * halfSpan, 0.309, 0.071]);
    for (const y of [shoulder - 0.292, shoulder]) s.box(ochre, [0, y, z], [2 * halfSpan, 0.027, 0.086]);
    s.box(pillar, [1.18 * k, 2.184, 1.34], [1.309, 0.113, 0.205], 0.039);
    s.box(cream, [1.18 * k, 2.142, 1.354], [1.252, 0.093, 0.188], 0.031);
  }
  return s;
}

export function commandLabel(c: CanvasRenderingContext2D) {
  const mid = c.canvas.width / 2;
  c.fillStyle = canvasEdge;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.fillStyle = cream;
  c.font = '900 57px Arial';
  c.fillText('P O L I C E', mid, 34);
  c.fillStyle = ochre;
  for (const side of [-1, 1]) for (const y of [23, 38]) c.fillRect(mid + side * 329 - 119, y, 238, 6);
}

const rowSpan = 5.84;
const front = -5.63;
export const waiting = { centreX: 226.94, front, hipY: 0.514, inset: 0.126, fit: 1.07, step: rowSpan / 6, seats: 6 };
export function waitingBenches(low: boolean) {
  const s = new Sculpt(low ? 5 : 7);
  for (let i = 0; i < waiting.seats; i++) {
    const x = (i - (waiting.seats - 1) / 2) * waiting.step;
    s.box(palette.navySeam, [x, 0.326, 0], [0.872, 0.066, 0.32], 0.035);
    s.box(canvas, [x, 0.592, -0.166], [0.862, 0.49, 0.067], 0.03);
    for (const dx of [-0.39, 0.39]) {
      s.rod(pillar, [x + dx, 0.06, -0.157], [x + dx, 0.319, 0.125], 0.032);
      s.rod(pillar, [x + dx, 0.06, 0.157], [x + dx, 0.319, -0.125], 0.032);
    }
  }
  return s;
}
