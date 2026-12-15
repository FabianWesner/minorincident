import { palette } from '../../../data/palette';
import { bone, box, honey, sea } from '../../../render/district/signCanvas';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { footprint } from '../../../render/LightField';
import { registration } from './reception';

const { brass, navy, tealDark, picketWhite, windowGlow, schoolBusYellow, redDark, denimBlue } = palette;
const sides = [-1, 1];
const pennant = { drop: 1.41, span: 0.79, top: 3.17 };
const arcadeZ = -44.67;
const lanternY = 2.25;
export const shopFront = { width: 2.86, height: 0.54, signY: 3.77, overhang: 0.48, setback: 1.86 };

/** Free-standing fair banners along the north arcade. The convoy can
 * knock down the street lamps, so each banner has its own weighted foot. */
export function streetColours() {
  const s = new Sculpt(6);
  const { top, drop, span } = pennant;
  const z = arcadeZ;
  for (const x of [-70, -51, -35, -19, -3, 29, 45, 61, 77]) {
    const side = x < 0 ? 1 : -1;
    s.rod(navy, [x, 0.07, z], [x, 0.26, z], 0.26, 0.22);
    s.rod(brass, [x, 0.26, z], [x, 0.34, z], 0.176, 0.12);
    s.rod(navy, [x, 0.33, z], [x, top + 0.13, z], 0.073, 0.047);
    s.egg(brass, [x, top + 0.16, z], [0.089, 0.113, 0.089]);
    const centre = x + side * (0.18 + span / 2);
    const mid = top - drop / 2;
    const cloth = side > 0 ? tealDark : denimBlue;
    for (const y of [top, top - drop]) {
      s.rod(navy, [x, y, z], [x + side * 1.05, y, z], 0.033);
      s.egg(brass, [x + side * 1.07, y, z], [0.061, 0.061, 0.061]);
    }
    s.box(cloth, [centre, mid, z], [span, drop, 0.026]);
    s.box(schoolBusYellow, [centre, mid - 0.48, z], [span, 0.088, 0.033]);
    s.box(picketWhite, [centre, mid, z], [0.152, 0.51, 0.041]);
    s.box(picketWhite, [centre, mid + 0.24, z], [0.35, 0.089, 0.042]);
    s.box(schoolBusYellow, [centre, mid + 0.38, z], [0.14, 0.148, 0.042]);
    s.box(picketWhite, [centre, mid - 0.29, z], [0.482, 0.068, 0.042]);
  }
  return s;
}

// Existing check-in awning. Hang low-voltage bulbs on a slack lead
// between the numbered bays without putting posts in the waiting area.
const bay = registration.spanM / 3;
const lampZ = registration.z + 0.28;
// Tensioned strips across the sloping roof, over the standing seams.
// The warm ends pick the counter out against the two green sleeping rows.
function awning(s: Sculpt) {
  const centre = registration.z - 1;
  const fall = Math.tan(0.164);
  const height = 3.025;
  const point = (x: number, d: number): Point => [x, height - d * fall, centre + d];
  const panels = 12;
  const width = registration.spanM / panels;
  for (let i = 0; i < panels; i++) {
    const x = registration.x - registration.spanM / 2 + i * width;
    const left = x + 0.023,
      right = x + width - 0.023;
    const cloth = i === 0 || i === panels - 1 ? schoolBusYellow : picketWhite;
    const edge = i % 2 ? 0.54 : -0.99;
    s.sheet(
      cloth,
      [
        [point(right, edge), point(left, edge)],
        [point(right, 1), point(left, 1)],
      ],
      [0.84, 1],
    );
  }
}

export function checkInLights() {
  const s = new Sculpt(6);
  awning(s);
  const spans = 6;
  for (let i = 0; i < 3; i++) {
    const start = registration.x + (i - 1.5) * bay;
    const point = (t: number): [number, number, number] => [start + bay * t, registration.y - 0.12 - 0.22 * Math.sin(Math.PI * t), lampZ];
    s.rod(brass, [start, registration.y, registration.z - 0.05], point(0), 0.023);
    for (let j = 1; j <= spans; j++) {
      const end = point(j / spans);
      s.rod(navy, point((j - 1) / spans), end, 0.016);
      if (j % 2 === 0) continue;
      const [x, y, z] = end;
      s.rod(navy, end, [x, y - 0.102, z], 0.032);
      s.egg(windowGlow, [x, y - 0.146, z], [0.074, 0.091, 0.074]);
    }
  }
  const last = registration.x + registration.spanM / 2;
  s.rod(brass, [last, registration.y, registration.z - 0.05], [last, registration.y - 0.12, lampZ], 0.023);
  return s;
}

export function reliefPools(doorX: number, doorZ: number) {
  function bulb(x: number, z: number) {
    return footprint({
      position: [x, lanternY, z],
      type: 'point',
      color: 'light_window_warm',
      intensity: 10.4,
      range: 5.2,
      direction: [0, -1, 0],
      flicker: 'none',
    });
  }
  // Check-in floodlights along the convoy turn and the north exit.
  const approach = [
    [12, -24],
    [13, -13],
    [-5, -16],
    [-16, -16],
    [-26, -16],
  ];
  const floods = approach.map(([x, z], i) =>
    footprint({
      position: [x, 4.7, z],
      type: 'point',
      color: i % 2 ? 'light_neon_blue' : 'light_window_warm',
      intensity: 7.6,
      range: 8.4,
      direction: [0, -1, 0],
      flicker: 'none',
    }),
  );
  return [
    ...floods,
    ...sides.map(side => bulb(doorX + side * 1.076, doorZ)),
    ...[-1, 0, 1].map(i => bulb(registration.x + i * bay, lampZ)),
  ];
}

export function hardwareFascia() {
  const s = new Sculpt(8);
  const { width, height, signY, overhang } = shopFront;
  s.box(tealDark, [0, signY, 0], [width + 0.12, height + 0.12, overhang * 2], 0.042);
  for (const side of sides) {
    s.box(brass, [0, signY + side * (height / 2 + 0.027), overhang], [width + 0.09, 0.056, 0.055]);
    const x = side * 1.076;
    s.rod(navy, [x, 3.18, 0.61], [x, lanternY, 0.61], 0.045);
    s.rod(redDark, [x, lanternY + 0.064, 0.61], [x, lanternY + 0.248, 0.61], 0.207, 0.062);
    s.egg(windowGlow, [x, lanternY, 0.61], [0.104, 0.132, 0.104]);
  }
  return s;
}

export function hardwareName(c: CanvasRenderingContext2D) {
  box(c, 0, 0, 900, 170, sea);
  c.fillStyle = bone;
  c.font = '900 99px Arial';
  c.fillText('KESSLER’S', 450, 58);
  c.fillStyle = honey;
  c.font = 'bold 43px Arial';
  c.fillText('H A R D W A R E', 450, 135);
}

// Sun blinds down on individual upper windows. The rear elevation of
// the north row faces the square, with four sash centres per floor.
export function northRow() {
  const s = new Sculpt(6);
  const blindWidth = 1.76;
  const shops = [
    {
      x: -46.9,
      facade: -24.5,
      shade: redDark,
      bays: [
        [0, 0],
        [1, 0],
        [3, 1],
        [0, 2],
      ],
    },
    {
      x: 0.89,
      facade: -24.67,
      shade: tealDark,
      bays: [
        [0, 0],
        [3, 0],
        [3, 1],
        [1, 2],
        [2, 2],
        [3, 2],
        [0, 3],
      ],
    },
  ];
  const offsets = [-4.17, -1.37, 1.37, 4.17];
  for (const { x, facade, shade, bays } of shops) {
    for (const [bay, level] of bays) {
      const centre = x + offsets[bay];
      const top = 5.67 + level * 2.85;
      const front = facade + 0.84;
      const stripes = 7;
      for (let j = 0; j < stripes; j++) {
        const left = centre + blindWidth * (j / stripes - 0.5);
        const right = left + blindWidth / stripes;
        const cloth = j % 2 ? palette.canvasTan : shade;
        s.sheet(
          cloth,
          [
            [
              [right, top, facade],
              [left, top, facade],
            ],
            [
              [right, top - 0.39, front],
              [left, top - 0.39, front],
            ],
          ],
          [0.81, 1],
        );
        s.box(cloth, [(left + right) / 2, top - 0.48, front], [blindWidth / stripes, 0.19, 0.046]);
      }
      for (const side of sides) {
        const hinge = centre + side * blindWidth * 0.46;
        s.rod(navy, [hinge, top - 0.91, facade], [hinge, top - 0.42, front], 0.025);
      }
    }
  }
  return s;
}
