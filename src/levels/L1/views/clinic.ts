import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

const teal = '#184e59',
  blue = '#396576',
  steel = '#9babb0',
  warm = '#ffe3a3',
  orange = '#f9733b';
export const boards = [
  ['deliveries', 61.6, -10],
  ['staff', 70.4, -10],
  ['bikes', 57.8, -7.9],
] as const;
type Site = (typeof boards)[number][0];

/** Three sets of the five sign footings face the street. The height,
 * support positions and keypad dimensions come from prop.lab-signs. */
export function signs(site: Site, compact: boolean) {
  const s = new Sculpt(8);
  const bikes = site === 'bikes';
  const base = site === 'staff' ? '#9b3c3b' : bikes ? '#255174' : teal;
  for (const x of [-1.688, -0.83, 0.031, 0.911, 1.801]) {
    const end = x > 1.5;
    s.box('#495362', [x, 0.033, -0.055], [end ? 0.34 : 0.24, 0.066, 0.176], compact ? 0 : 0.018);
    s.box(steel, [x, 0.61, -0.055], [end ? 0.165 : 0.085, 1.16, 0.093]);
    for (const y of [0.109, 0.267]) s.box(base, [x, y, -0.055], [end ? 0.18 : 0.12, 0.076, 0.124]);
    if (x < 1.5) s.egg(warm, [x, 1.225, -0.055], [0.056, 0.054, 0.056], 6);
  }
  // Folded metal rim, light edge, recessed face.
  s.box(base, [0.012, 0.819, -0.012], [2.58, 0.829, 0.111], 0.05);
  s.box('#e2bd78', [0.012, 0.819, 0.043], [2.51, 0.77, 0.027], 0.028);
  s.box(base, [0.012, 0.819, 0.061], [2.473, 0.729, 0.016]);
  for (const x of [-1.194, 1.217]) for (const y of [0.52, 1.116]) s.egg(steel, [x, y, 0.073], [0.022, 0.022, 0.011], 6);
  const x = -1.688;
  s.box(base, [x, 0.808, -0.02], [0.666, 0.795, 0.095], 0.035);
  s.box(warm, [x, 0.808, 0.023], [0.614, 0.747, 0.036], 0.02);
  // A small tactile post at the end of each run.
  s.box(base, [1.801, 0.822, -0.015], [0.42, 0.637, 0.243], 0.044);
  s.box('#292b41', [1.801, 0.805, 0.112], [0.338, 0.482, 0.034], 0.025);
  s.box(bikes ? warm : '#a1f3ab', [1.801, 0.941, 0.137], [0.263, 0.08, 0.019]);
  for (const x of [1.71, 1.8, 1.89]) for (const y of [0.633, 0.716, 0.8]) s.box(steel, [x, y, 0.137], [0.067, 0.053, 0.021]);
  s.box(steel, [1.801, 1.137, -0.003], [0.448, 0.077, 0.288], 0.019);
  return s;
}

export function signText(site: Site) {
  return (ctx: CanvasRenderingContext2D) => {
    const stripe = site === 'staff' ? '#a83739' : site === 'bikes' ? '#20567b' : '#165358';
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, 800, 240);
    const line = (text: string, size: number, y: number, color: string) => {
      ctx.font = '900 ' + size + 'px Arial, sans-serif';
      ctx.fillStyle = color;
      ctx.fillText(text, 400, y, 735);
    };
    line(site === 'bikes' ? 'S U N S E T   G R O V E' : 'M E D I C A L    A N N E X', 41, 53, warm);
    line(site === 'bikes' ? 'BIKE PARKING' : site === 'staff' ? 'STAFF ONLY' : 'DELIVERIES', 114, 157, '#fff6dc');
  };
}

export function signBadge(site: Site) {
  return (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#ffedc9';
    c.fillRect(0, 0, 256, 300);
    if (site === 'staff') {
      c.fillStyle = '#ae3439';
      c.beginPath();
      c.arc(128, 150, 106, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff9e0';
      c.fillRect(51, 129, 154, 42);
    } else if (site === 'deliveries') {
      c.fillStyle = teal;
      c.beginPath();
      c.moveTo(20, 120);
      c.lineTo(129, 120);
      c.lineTo(129, 47);
      c.lineTo(238, 150);
      c.lineTo(129, 253);
      c.lineTo(129, 180);
      c.lineTo(20, 180);
      c.fill();
    } else {
      c.lineWidth = 12;
      c.strokeStyle = '#20567b';
      c.lineJoin = 'round';
      c.lineCap = 'round';
      for (const x of [57, 199]) {
        c.beginPath();
        c.arc(x, 180, 43, 0, Math.PI * 2);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(199, 180);
      c.lineTo(160, 77);
      c.lineTo(185, 77);
      c.moveTo(170, 104);
      c.lineTo(120, 180);
      c.lineTo(57, 180);
      c.lineTo(95, 109);
      c.lineTo(168, 109);
      c.moveTo(120, 180);
      c.lineTo(87, 87);
      c.moveTo(67, 85);
      c.lineTo(104, 85);
      c.stroke();
    }
  };
}

// The original three-metre opening lies between the two inner posts.
export const gateAxis = 1.638;
export const gateSite = { x: 66, z: -10.9 };
/** Whether a line of sight passes the bars beside the opening, or those along the yard. */
export function throughBars(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const ax = a.x - gateSite.x,
    az = a.z - gateSite.z,
    bx = b.x - gateSite.x,
    bz = b.z - gateSite.z;
  if (az * bz < 0) {
    const x = Math.abs(ax + ((bx - ax) * az) / (az - bz));
    if (x > gateAxis - 0.2 && x < 7.6) return true;
  }
  for (const side of [-7.5, 7.5]) if ((ax - side) * (bx - side) < 0 && az + ((bz - az) * (side - ax)) / (bx - ax) < 0) return true;
  return false;
}
function upright(s: Sculpt, x: number, width: number, compact: boolean) {
  s.box(teal, [x, 0.962, 0], [width, 1.923, width], compact ? 0 : 0.022);
  s.box('#485567', [x, 0.123, 0], [width + 0.036, 0.246, width + 0.037], 0.014);
  s.box(steel, [x, 1.927, 0], [width + 0.036, 0.072, width + 0.037], 0.012);
  for (const h of [0.253, 1.81]) s.box(warm, [x, h, 0], [width + 0.028, 0.056, width + 0.028]);
}

export function gate(compact: boolean) {
  const s = new Sculpt(8);
  for (const k of [-1, 1]) {
    const tip = k * 7.45;
    upright(s, tip, 0.173, compact);
    s.egg(steel, [tip, 1.964, 0], [0.093, 0.055, 0.093]);
    s.box('#5d7c8b', [4.5 * k, 1.893, 0], [5.91, 0.068, 0.094]);
    s.box(steel, [4.5 * k, 0.108, 0], [5.91, 0.063, 0.078]);
    s.box(teal, [4.5 * k, 0.203, 0], [5.91, 0.137, 0.07]);
    s.box('#5d7c8b', [7.5 * k, 1.893, -7.834], [0.093, 0.068, 15.557]);
    s.box(teal, [7.5 * k, 0.203, -7.834], [0.07, 0.137, 15.557]);
  }
  return s;
}

export function pillar(compact: boolean) {
  const s = new Sculpt(8);
  upright(s, 0, 0.236, compact);
  s.box(warm, [0, 1.003, 0.114], [0.113, 1.374, 0.022]);
  for (let j = 0; j < 6; j++) s.box(orange, [0, 0.42 + j * 0.25, 0.13], [0.141, 0.088, 0.023]);
  s.profile(
    '#334a58',
    [0, 1.958, 0],
    [
      [0, 0.133, 0.133],
      [0.054, 0.133, 0.133],
      [0.074, 0.095, 0.095],
    ],
    12,
  );
  s.rod(steel, [0, 2.213, 0], [0, 2.235, 0], 0.089, 0.07, 12);
  if (!compact)
    for (let j = 0; j < 4; j++) {
      const dx = 0.089 * Math.cos((j * Math.PI) / 2),
        dz = 0.089 * Math.sin((j * Math.PI) / 2);
      s.rod(steel, [dx, 2, dz], [dx, 2.224, dz], 0.008, 0.008, 5);
    }
  return s;
}

export function lens() {
  const s = new Sculpt(16);
  s.profile(
    '#ffffff',
    [0, 2.015, 0],
    [
      [0, 0.091, 0.091],
      [0.152, 0.091, 0.091],
      [0.206, 0.073, 0.073],
    ],
  );
  const g = s.geometry();
  const { color, position: p } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const u = p.getZ(i) + 0.4 * p.getX(i);
    const v = p.getY(i);
    const light = 0.5 + Math.max(0, u) * 4.7 + Math.max(0, 1 - 35 * Math.abs(u - 0.075)) * 0.92;
    const shade = light * (v < 2.04 ? 0.47 : v > 2.21 ? 0.76 : 1);
    color.setXYZ(i, shade, shade, shade);
  }
  return g;
}

type Point3 = { x: number; y: number; z: number };
/** Hide the lamp and its pillar together only when their 2.24 m vertical
 * segment actually crosses the sightline to the courier. */
export function blocksCourier(post: Point3, eye: Point3, courier: Point3) {
  const dx = eye.x - courier.x,
    dz = eye.z - courier.z;
  const x = post.x - courier.x,
    z = post.z - courier.z;
  const t = (dx * x + dz * z) / (dx * dx + dz * dz || 1);
  if (t <= 0 || t >= 1 || Math.hypot(x - dx * t, z - dz * t) > 0.535) return false;
  const ankle = courier.y + 0.178;
  return ankle + (eye.y - ankle) * t < post.y + 2.235;
}

// The six feet sit on the loading slabs at 170 mm. Each loose U lock
// hangs on the outer face, leaving all three wheel bays free.
export function stands(compact: boolean) {
  const s = new Sculpt(8);
  for (const x of [-0.8, 0, 0.8]) {
    for (const z of [-0.36, 0.36]) {
      s.profile(
        teal,
        [x, 0.174, z],
        [
          [0, 0.106, 0.106],
          [0.06, 0.104, 0.104],
          [0.105, 0.075, 0.075],
        ],
      );
      s.rod(blue, [x, 0.265, z], [x, 0.734, z], 0.057, 0.057);
      for (const y of [0.37, 0.65]) s.rod(warm, [x, y, z], [x, y + 0.042, z], 0.063, 0.063);
    }
    s.rod(teal, [x, 0.995, -0.18], [x, 0.995, 0.18], 0.064, 0.064);
    for (const z of [-0.158, 0.158]) s.rod(orange, [x, 0.995, z - 0.027], [x, 0.995, z + 0.027], 0.07, 0.07);
  }
  for (const z of [-0.577, 0.577]) {
    s.box(teal, [0, 0.173, z], [2.219, 0.009, 0.061]);
    for (const x of [-1.032, 1.032]) s.box(warm, [x, 0.18, z], [0.089, 0.01, 0.063]);
  }
  if (!compact) {
    const x = -0.741;
    s.rod('#263045', [x, 0.681, 0.342], [x, 0.681, 0.567], 0.022, 0.022);
    s.rod('#263045', [x, 0.428, 0.567], [x, 0.681, 0.567], 0.022, 0.022);
    s.rod('#263045', [x, 0.428, 0.342], [x, 0.681, 0.342], 0.022, 0.022);
    s.box(orange, [x, 0.441, 0.455], [0.092, 0.087, 0.313], 0.018);
    s.egg(teal, [x, 0.445, 0.611], [0.027, 0.023, 0.012]);
  }
  return s;
}

/** Cased light strips sit just below the canopy. Only the diffuser,
 * badge, reader and gate lenses are on the backup circuit. */
export function entranceLights() {
  const s = new Sculpt(8),
    white = '#ffffff';
  // The alarm diffuser sits just in front of the Annex sign's enamel ring.
  s.medicalRing(white, [-2.21, 3.31, 2.92], 'z', 0.506, 0.045);
  s.box(white, [0.16, 2.664, 3.52], [2.088, 0.045, 0.052], 0.014);
  for (const x of [-0.386, 0.71]) s.box(white, [x, 2.602, 3.165], [0.889, 0.047, 0.168], 0.018);
  s.box(white, [1.35, 1.687, 2.683], [0.11, 0.1, 0.02], 0.012);
  s.box(white, [1.66, 2.53, 2.726], [0.241, 0.222, 0.188], 0.036);
  return s.geometry();
}

export function portico(s: Sculpt) {
  const night = palette.blueTrim;
  const trim = palette.tealLight;
  // Copper standing seams overlaid on the canopy. Drain away from the door.
  for (const x of [-0.893, -0.371, 0.16, 0.692, 1.21]) {
    s.rod(trim, [x, 2.889, 2.794], [x, 2.796, 3.478], 0.019);
  }
  s.box(night, [0.16, 2.77, 3.465], [2.213, 0.117, 0.105], 0.027);
  s.box(trim, [0.16, 2.795, 3.521], [2.14, 0.024, 0.015]);
  for (const x of [-0.386, 0.71]) s.box(night, [x, 2.662, 3.165], [1.013, 0.096, 0.26], 0.024);
  // A pair of wide protective flutes, two key straps and rubber feet
  // on the back corner. The duct wraps around to the security camera.
  for (const z of [1.209, 1.337]) {
    s.rod('#577182', [3.337, 0.24, z], [3.337, 3.84, z], 0.043, 0.043, 10);
    for (const y of [0.53, 1.73, 3.16]) s.box(night, [3.277, y, z], [0.246, 0.075, 0.142], 0.013);
  }
  s.rod(night, [3.337, 3.16, 1.337], [3.337, 3.16, 1.86], 0.028);
  s.box(night, [3.281, 3.16, 1.86], [0.251, 0.277, 0.248], 0.019);
  s.box(night, [3.574, 3.188, 2.064], [0.189, 0.142, 0.041], 0.018);
  s.rod(palette.uiDark, [3.574, 3.188, 2.062], [3.574, 3.188, 2.117], 0.069, 0.056, 10);
  s.egg(palette.plaidBlue, [3.574, 3.188, 2.12], [0.036, 0.036, 0.015]);
  s.egg(orange, [3.641, 3.245, 2.08], [0.015, 0.015, 0.017]);
}
