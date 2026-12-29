import { CatmullRomCurve3, Vector3 } from 'three';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { l2Anchors, l2Truck } from '../data';

const rubber = '#202434',
  steel = '#cedbe0',
  brass = '#ffb338',
  red = '#e83d23';
export const hoseColor = '#ffc342';
export const [standX, standZ] = l2Anchors['l2-crew-5'];

/** Rear coupling at local x = 0. Black barrel, brass collars, red shutoff bail and flared tip. */
export function nozzle() {
  const s = new Sculpt();
  const barrel = (color: string, a: number, b: number, r: number, end = r) => s.rod(color, [a, 0, 0], [b, 0, 0], r, end, 12);
  barrel(rubber, 0, 0.71, 0.068);
  barrel(brass, 0, 0.09, 0.084);
  barrel(steel, 0.21, 0.39, 0.071);
  barrel(brass, 0.51, 0.65, 0.079, 0.109);
  barrel(rubber, 0.64, 0.76, 0.116);
  barrel(steel, 0.745, 0.79, 0.11, 0.084);
  for (const z of [-0.078, 0.078]) s.rod(red, [0.34, 0, z], [0.24, 0.155, z], 0.024);
  s.rod(red, [0.24, 0.155, -0.078], [0.24, 0.155, 0.078], 0.032);
  return s.geometry();
}

export const hoseEnd = new Vector3(standX - 0.7, 0.063, standZ + 1.23);

const x = standX - 0.25,
  z = standZ + 4.65;
export function hosePath() {
  return new CatmullRomCurve3([
    hoseEnd,
    new Vector3(x - 1.32, 0.063, z - 3.2),
    new Vector3(x - 1.06, 0.063, z - 2.68),
    new Vector3(x + 0.08, 0.063, z - 2.43),
    new Vector3(x + 0.15, 0.063, z - 1.82),
    new Vector3(x - 1.22, 0.063, z - 1.5),
    new Vector3(x - 1.25, 0.063, z - 0.89),
    new Vector3(x - 0.18, 0.08, z - 0.74),
    new Vector3(x - 0.09, 0.18, z),
  ]);
}

/** A wheeled reel on the grass edge, well behind the truck. The whole line stays on the lower paving. */
export function washKit() {
  const s = new Sculpt();
  const axle = (ink: string, a: number, b: number, r: number, y = 0.47) => s.rod(ink, [x + a, y, z], [x + b, y, z], r, r, 18);
  axle(rubber, -0.25, 0.25, 0.29);
  for (let i = -3; i <= 3; i++) axle(hoseColor, i * 0.068 - 0.031, i * 0.068 + 0.031, 0.318);
  for (const sign of [-1, 1]) {
    const dx = x + sign * 0.3;
    axle(red, sign * 0.24, sign * 0.285, 0.39);
    axle(steel, sign * 0.29, sign * 0.33, 0.17);
    axle(rubber, sign * 0.33, sign * 0.4, 0.085);
    axle(rubber, sign * 0.31, sign * 0.4, 0.134, 0.15);
    for (const side of [-1, 1]) s.rod(rubber, [dx, 0.51, z], [dx, 0.05, z + side * 0.4], 0.042);
    s.rod(steel, [dx, 0.48, z], [dx, 1.01, z + 0.36], 0.026);
  }
  s.rod(rubber, [x - 0.31, 1.01, z + 0.36], [x + 0.31, 1.01, z + 0.36], 0.047);
  const bucket: Point = [l2Truck.x + 1.58, 0.018, l2Truck.z + 2.87];
  s.profile('#239fce', bucket, [
    [0, 0.196, 0.196],
    [0.385, 0.249, 0.249],
    [0.413, 0.235, 0.235],
  ]);
  const [bx, , bz] = bucket;
  s.rod(steel, [bx, 0.389, bz], [bx, 0.421, bz], 0.26, 0.26, 16);
  s.rod('#66c4e7', [bx, 0.42, bz], [bx, 0.425, bz], 0.228, 0.228, 16);
  for (let i = 0; i < 12; i++) s.egg('#ebffff', [bx + 0.17 * Math.cos(i * 2), 0.43, bz + 0.16 * Math.sin(i * 2)], [0.062, 0.045, 0.062], 6);
  s.box('#ffcf28', [bx + 0.11, 0.507, bz], [0.212, 0.126, 0.34], 0.036, -0.41);
  return s.geometry();
}

/** Striped relief blankets draped over each seated pair's knees. */
export function blankets() {
  const s = new Sculpt();
  for (let i = 1; i <= 4; i++) {
    const [x, z] = l2Anchors['l2-bench-' + i];
    const cloth = ['#e88d46', '#528a9f', '#df7851', '#519995'][i - 1];
    // Mrs Alvarez's lies over her apron and its pocket.
    const lap = i === 1 ? 0.04 : 0;
    const row = (dx: number, y: number): Point[] =>
      Array.from({ length: 13 }, (_, j) => [
        x + dx + 0.02 * Math.sin(j * 2),
        y + 0.022 * Math.cos(j * 2) - 0.09 * ((j - 6) / 6) ** 4,
        z + (j - 6) * 0.046,
      ]);
    const folds = [
      row(0.06, 1.046),
      row(0.29, 1.031 + lap),
      row(0.46 + lap, 0.97 + lap),
      row(0.49 + lap, 0.752),
      row(0.49 + lap, 0.702),
      row(0.5 + lap, 0.636),
    ];
    for (let j = 0; j < folds.length - 1; j++) s.sheet(j === 3 ? '#ffebc1' : cloth, [folds[j], folds[j + 1]], [0.85, 1]);
  }
  return s.geometry();
}
