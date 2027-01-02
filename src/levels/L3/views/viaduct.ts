import { highwayPoint } from '../../../content/districts/highwayRamp';
import type { Placement } from '../../../content/districts/types';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

const { navy, uiDark, silver, schoolBusYellow: amber, picketWhite: white, brick, tealDark, tealLight, windowGlow } = palette;

// The kit's top rail is 2.575 m off the centreline and 94 cm above it.
// Keep the boards outside the carriageway, on the outside of each bend.
function bend(s: Sculpt, ramp: Placement) {
  // The ramps are identical kits turned end for end.
  const side = ramp.yaw > 1 ? 1 : -1;
  for (const delta of [-0.065, 0, 0.065]) {
    const [x, y, z] = highwayPoint(ramp, 0.75 + delta, 2.65);
    const yaw = -side * 0.74;
    const c = Math.cos(yaw),
      a = Math.sin(yaw);
    s.box(navy, [x, y + 1.16, z], [0.09, 0.52, 0.09]);
    s.box(amber, [x, y + 1.56, z], [0.076, 0.71, 0.67], 0, yaw);
    for (const sign of [-1, 1]) {
      s.rod(
        uiDark,
        [x - 0.045 * c + side * 0.14 * a, y + 1.56 + sign * 0.25, z + 0.045 * a + side * 0.14 * c],
        [x - 0.045 * c - side * 0.12 * a, y + 1.56, z + 0.045 * a - side * 0.12 * c],
        0.061,
        0.061,
        5,
      );
    }
  }
}

// The other bend carries maintenance lights. Short sleeves follow the
// changing height and tangent of the steel without bridging the curve.
function workLights(s: Sculpt, ramp: Placement) {
  for (let i = -6; i <= 6; i++) {
    const t = 0.25 + i / 56;
    const [x, y, z] = highwayPoint(ramp, t, -2.57);
    const [u, , v] = highwayPoint(ramp, t + 0.001, -2.57);
    const yaw = Math.atan2(z - v, u - x);
    s.box(i % 2 ? white : palette.redDark, [x, y + 0.8, z], [0.54, 0.37, 0.265], 0, yaw);
    if (i % 3) continue;
    s.box(navy, [x, y + 1.18, z], [0.105, 0.46, 0.1]);
    s.box(navy, [x, y + 1.47, z], [0.24, 0.32, 0.36], 0, yaw);
    s.box(windowGlow, [x, y + 1.47, z], [0.25, 0.2, 0.26], 0, yaw);
  }
}

// Across the rails in the fenced freight yard. The hoist stops clear of the train roof.
function gantry(s: Sculpt) {
  const x = 186,
    z = 16;
  for (const side of [-1, 1]) {
    const foot = z + side * 6.7;
    s.box(navy, [x, 0.42, foot], [4.6, 0.84, 0.92]);
    for (const k of [-1, 1]) {
      s.rod(brick, [x + 1.9 * k, 0.7, foot], [x + k * 0.58, 9.5, foot], 0.28, 0.28, 6);
      s.rod(amber, [x + k * 0.58, 7.3, foot], [x + k * 0.58, 9.45, foot - side * 2.1], 0.12);
    }
    s.box(brick, [x, 4.6, foot], [2.78, 0.42, 0.36]);
    s.box(navy, [x, 9.25, foot], [2.1, 0.28, 1.1]);
    s.box(windowGlow, [x, 9.06, foot], [1.73, 0.15, 0.74]);
  }
  s.box(navy, [x, 10.72, z - 2], [2.06, 0.8, 2.48]);
  s.box(amber, [x, 8.86, z - 2], [1.67, 1.49, 1.84]);
  s.box(tealDark, [x, 8.97, z - 2], [1.7, 0.84, 1.87]);
  for (const k of [-1, 1]) {
    s.box(brick, [x + k * 0.58, 9.8, z], [0.41, 0.88, 16]);
    s.box(amber, [x + k * 0.58, 10.28, z], [0.5, 0.12, 16.1]);
    s.box(silver, [x + k * 0.6, 7.1, z - 2], [0.05, 2.4, 0.05]);
  }
  s.box(amber, [x, 5.94, z - 2], [2.49, 0.34, 0.44]);
}

// The north service yard. The tank and its catwalk rise above the parapet.
function waterTower(s: Sculpt) {
  const x = 172,
    z = -11;
  for (const side of [-1, 1]) {
    for (const k of [-1, 1]) {
      const foot = x + side * 1.74,
        edge = z + k * 1.74;
      s.box(navy, [foot, 4.45, edge], [0.34, 8.9, 0.34]);
      s.rod(silver, [foot, 4, edge], [foot, 8.8, z - k * 1.74], 0.078);
      s.rod(tealDark, [foot, 4, edge], [x - side * 1.74, 8.8, edge], 0.085);
    }
  }
  const at: [number, number, number] = [x, 0, z];
  s.profile(tealLight, at, [
    [7.3, 0.46, 0.46],
    [9, 2.9, 2.9],
    [12.4, 2.9, 2.9],
  ]);
  s.profile(navy, at, [
    [12.4, 3.13, 3.13],
    [13.64, 0.31, 0.31],
  ]);
  s.rod(tealDark, [x, 0, z], [x, 7.4, z], 0.43);
  for (const y of [9.24, 11.96])
    s.profile(white, at, [
      [y, 2.93, 2.93],
      [y + 0.19, 2.93, 2.93],
    ]);
  s.profile(navy, at, [
    [8.81, 3.37, 3.37],
    [9, 3.37, 3.37],
  ]);
  s.rod(navy, [x, 13.6, z], [x, 14.23, z], 0.19);
  s.rod(windowGlow, [x, 14.23, z], [x, 14.63, z], 0.21);
  for (let i = 0; i < s.segments; i++) {
    const angle = (2 * Math.PI * i) / s.segments;
    const u = x + 3.28 * Math.cos(angle),
      v = z + 3.28 * Math.sin(angle);
    const next = angle + (2 * Math.PI) / s.segments;
    s.box(amber, [u, 9.42, v], [0.075, 0.9, 0.075]);
    s.rod(amber, [u, 9.85, v], [x + 3.28 * Math.cos(next), 9.85, z + 3.28 * Math.sin(next)], 0.051, 0.051, 5);
  }
}

// Service beacons on the straight rail and scraps trapped against its foot.
// The paint stops at 2.025 m and the outer steel shoe begins at 2.30 m.
function spanEdges(s: Sculpt) {
  const papers = [white, silver, palette.khakiLight, palette.denimLight];
  for (const side of [-1, 1]) {
    const z = side * 2.58;
    for (const x of [168.1, 178.9]) {
      s.box(navy, [x, 6.72, z], [0.26, 0.19, 0.24]);
      s.rod(amber, [x, 6.81, z], [x, 7.08, z], 0.115, 0.092);
      s.rod(windowGlow, [x, 6.88, z], [x, 7.02, z], 0.118, 0.108);
    }
    const start = side > 0 ? 169.1 : 174.8;
    for (let i = 0; i < 13; i++) {
      const x = start + i * i * 0.024;
      s.box(papers[i % papers.length], [x, 5.714 + (i % 3) * 0.004, side * (2.14 + (i % 4) * 0.022)], [0.13, 0.004, 0.17], 0, i * 2.4);
    }
  }
}

export function viaductDetails(placements: readonly Placement[], low: boolean) {
  const s = new Sculpt(low ? 12 : 20);
  for (const ramp of placements) {
    if (ramp.assetId !== 'kit.highway-onramp') continue;
    // The sloping kit ends on a diagonal, but the road lip meets it square. Back the open
    // corner up to the kerb, 1 cm under both surfaces so the asphalt never flickers.
    const [x, y, z] = highwayPoint(ramp, 1);
    const side = ramp.yaw > 1 ? -1 : 1;
    s.box(palette.asphalt, [x - side * 0.85, y - 0.1, z + side * 1.12], [2.12, 0.18, 2.38]);
    bend(s, ramp);
    workLights(s, ramp);
  }
  spanEdges(s);
  waterTower(s);
  gantry(s);
  return s;
}
