import { Sculpt } from '../../../render/props/Sculpt';
import { crossing } from '../../../content/districts/crossing';
import { lineDistance } from '../../../render/NightAccents';
import { railDistance } from '../driving/trainLoop';
import { guide } from './switchback';

const zinc = '#b3bfc1',
  steel = '#536477',
  ochre = '#ef9835';

// Beyond the fork the completion drive follows the inside of the highway.
// Keep the full footprint off both surfaces, the train and the field cuts.
function clearVerge(x: number, z: number, radius: number) {
  return (
    Math.abs(x) > radius + 7 &&
    Math.abs(x - 380) > radius + 7 &&
    lineDistance(
      [x, z],
      [
        [350, -330],
        [-250, -30],
      ],
    ) >
      radius + 7 &&
    railDistance(x, z) > radius + 6 &&
    crossing.routes.every(r => lineDistance([x, z], r.points) > radius + r.width / 2 + 2 && lineDistance([x, z], r.detour) > radius + 6.5)
  );
}

function granary(s: Sculpt, x: number, z: number, h: number) {
  s.profile(
    '#d8c8a9',
    [x, 0, z],
    [
      [0, 2.9, 2.9],
      [h, 2.9, 2.9],
    ],
    12,
  );
  for (const y of [0.6, h * 0.52, h - 1]) s.rod('#a53624', [x, y, z], [x, y + 0.64, z], 2.96, 2.96, 12);
  s.profile(
    steel,
    [x, h, z],
    [
      [0, 3.2, 3.2],
      [1.7, 0.54, 0.54],
      [2.25, 0.54, 0.54],
    ],
    12,
  );
  for (const u of [-0.38, 0.38]) s.rod(steel, [x - 3, 0, z + u], [x - 3, h, z + u], 0.075, 0.075, 4);
  for (let y = 0.4; y < h; y += 0.59) s.box(zinc, [x - 3, y, z], [0.1, 0.078, 0.83]);
}

function windbreak(s: Sculpt) {
  for (let i = 0; i < 18; i++) {
    const x = -304 + i * 10.4,
      z = -295 - i * 0.64 + Math.sin(i) * 2,
      h = 7 + 2 * Math.cos(i * 4);
    if (!clearVerge(x, z, 2.5)) continue;
    s.rod('#563b30', [x, 0, z], [x, h * 0.72, z], 0.41, 0.2, 5);
    for (const side of [-1, 1]) {
      const y = h + side * 0.96;
      s.profile(
        i % 4 === 0 ? '#d18b32' : side === 1 ? '#96a448' : '#66773e',
        [x, 0, z],
        [
          [1.6, 0.46, 0.54],
          [y * 0.55, 1.48, 1.34, 0.43 * side],
          [y, 0.75, 0.91, 0.76 * side],
          [y + 1, 0, 0, 0.98 * side],
        ],
        6,
      );
    }
  }
  // Broken feeder leaning into the orchard.
  s.rod('#805137', [-215, 0, -302.5], [-215, 2.7, -302.5], 0.34, 0.26, 6);
  s.rod('#af8052', [-215, 2.5, -302.5], [-204, 0.33, -302.5], 0.25, 0.18, 6);
  for (const x of [-205, -206]) {
    const y = x === -205 ? 0.56 : 0.78;
    s.box(steel, [x, y, -302.5], [0.2, 0.23, 5]);
    for (const z of [-304.5, -303.5, -301.5, -300.5]) s.rod(zinc, [x, y, z], [x, y + 0.48, z], 0.13, 0.13, 5);
  }
}

// Wheeled irrigation spans, staggered down the field on the far side of the windbreak.
function pivot(s: Sculpt, x: number, z: number) {
  const pipe = 5.8;
  for (let i = 0; i <= 3; i++) {
    const u = x + i * 15;
    for (const side of [-1, 1]) {
      const v = z + side * 2;
      s.rod(steel, [u, pipe, z], [u, 0.68, v], 0.14, 0.14, 5);
      s.rod('#292335', [u - 0.32, 0.78, v], [u + 0.32, 0.78, v], 0.78, 0.78, 8);
      s.rod(ochre, [u - 0.35, 0.78, v], [u + 0.35, 0.78, v], 0.37, 0.37, 6);
    }
    s.box(ochre, [u, pipe, z], [0.72, 0.87, 1.16]);
    if (!i) continue;
    s.rod(zinc, [u - 15, pipe, z], [u, pipe, z], 0.26, 0.26, 6);
    for (const a of [u - 15, u]) s.rod(steel, [a, pipe, z], [u - 7.5, pipe - 1.6, z], 0.092, 0.092, 4);
    for (let n = 1; n < 6; n++) {
      const v = u - n * 2.5;
      s.rod(steel, [v, pipe, z], [v, 2.6, z], 0.055, 0.055, 4);
      s.box(ochre, [v, 2.6, z], [0.32, 0.29, 0.32]);
    }
  }
}

export function* harvest() {
  const yard = new Sculpt(6);
  granary(yard, -383, -100, 9);
  granary(yard, -376, -111, 13);
  granary(yard, -354, -182, 11);
  yield yard;
  const orchard = new Sculpt(6);
  windbreak(orchard);
  yield orchard;
  for (const [x, z] of [
    [-98, -292],
    [82, -281],
    [165, -285],
  ]) {
    const machine = new Sculpt(6);
    pivot(machine, x, z);
    yield machine;
  }
}

export function stalks(s: Sculpt, x: number, z: number, yaw: number, side: number, index: number) {
  if (!clearVerge(x, z, 1.1)) return;
  if (index % 3 === 0) guide(s, x, z, yaw, side);
  for (let j = 0; j < 7; j++) {
    const u = x + 0.71 * Math.sin(2.4 * j),
      v = z + 0.68 * Math.cos(2.4 * j);
    const h = 0.68 + 0.41 * Math.sin(index + j * 4);
    s.rod(j % 2 ? '#bd872f' : '#a6ab43', [u, 0, v], [u + 0.24, h, v], 0.095, 0.032, 4);
    s.rod('#ffd076', [u + 0.24, h, v], [u + 0.33, h + 0.26, v], 0.071, 0.029, 4);
  }
}
