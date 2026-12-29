// Light rigs of the film lab. A rig is data only: a sky/ground gradient, up to six softboxes and two shadowed lights.
// The page evaluates it in the shader (sharp and blurred reflections) and here on the CPU (spherical harmonics for the fill).
import { Color, Vector3 } from 'three/webgpu';
import { timeOfDay } from '../../src/data/timeOfDay';

export type Light = {
  /** Towards the light. */
  dir: Vector3;
  /** What a white matte surface facing the light returns. */
  color: Color;
  /** Half width and height of the light as seen from the figure (tangent). */
  w: number;
  h: number;
  /** Width of the penumbra per metre of distance to the blocker. */
  spread: number;
};
export type Softbox = { dir: Vector3; color: Color; w: number; h: number; soft: number };
export type Rig = {
  name: string;
  /** Turns figure and close cameras together, so that the game camera (azimuth 45 degrees) sees the figure's front. */
  yaw: number;
  sky: Color;
  horizon: Color;
  ground: Color;
  boxes: Softbox[];
  key: Light;
  rim: Light;
  exposure: number;
  /** The lighter's helper: a big soft light near the camera without a shadow, on figures only, so that no face drowns. */
  face: { dir: Vector3; color: Color };
  backdrop: [Color, Color];
  floor: Color;
  bloom: number;
  cyclorama: boolean;
  /** Share of the rim light on the floor: a rim that stands for the sky must not cast a second shadow there. */
  rimFloor: number;
  /** Rim light on hair (1), and how brightly dead eyes burn (1). */
  rimHair?: number;
  ember?: number;
};
const col = (hex: string, k = 1) => new Color(hex).multiplyScalar(k);
/** Azimuth 0 is the figure's front, positive towards its left (+X); elevation in degrees. */
const at = (azimuth: number, elevation: number) => {
  const a = (azimuth * Math.PI) / 180,
    e = (elevation * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
};
const box = (dir: Vector3, w: number, h: number, color: Color, soft = 0.04): Softbox => ({ dir, w, h, color, soft });

function studio(): Rig {
  return {
    name: 'studio',
    yaw: 0,
    sky: col('#b8c2d4', 0.24),
    horizon: col('#b9bcc4', 0.15),
    ground: col('#9a908c', 0.13),
    boxes: [
      box(at(-62, 18), 0.8, 1.1, col('#a9c6ff', 0.5), 0.12), // cool fill
      box(at(0, 82), 0.9, 0.9, col('#ffffff', 0.55), 0.2), // overhead
      box(at(75, 5), 0.18, 1.3, col('#fff4ec', 1.0), 0.05), // strip on the key side
      box(at(178, 12), 1.4, 0.5, col('#c9d6ff', 0.5), 0.2),
    ],
    key: { dir: at(38, 42), color: col('#fff4f1', 1.6), w: 0.36, h: 0.42, spread: 0.36 },
    rim: { dir: at(-148, 36), color: col('#ffebdc', 1.25), w: 0.22, h: 0.6, spread: 0.15 },
    exposure: 1,
    face: { dir: at(-25, 10), color: col('#ffeef0', 0.16) },
    backdrop: [col('#8b8f96', 0.75), col('#4e535c', 0.7)],
    floor: col('#8f9299', 0.62),
    bloom: 0.035,
    cyclorama: true,
    rimFloor: 0.4,
    rimHair: 0.6,
    ember: 0.8,
  };
}

/** The sun, shade and fog colours are read from the game's presets; brightness and fill are balanced for this shading. */
function day(): Rig {
  const p = timeOfDay.morning,
    look = p.look!;
  const sun = new Vector3().setFromSphericalCoords(1, look.sunPolar!, look.sunAzimuth!);
  return {
    name: 'day',
    yaw: Math.PI / 4 - 0.42,
    sky: col(look.skyAmbient!, 0.42),
    horizon: col(p.sky, 0.3),
    ground: col(look.groundAmbient!, 0.17),
    boxes: [
      box(new Vector3(0.75, 0.62, 0.95).normalize(), 0.62, 0.5, col('#dfeaff', 1.15), 0.1), // open sky over the street
      box(new Vector3(-1, 0.25, 0.4).normalize(), 0.6, 0.35, col('#ffd9b4', 0.55), 0.1), // sunlit house fronts
      box(new Vector3(0.3, -1, 0.5).normalize(), 1.2, 1.2, col('#f2b58c', 0.2), 0.4), // pavement bounce
    ],
    key: { dir: sun, color: col(look.sun!, look.sunIntensity! * 1.75).lerp(col('#fff6ec', look.sunIntensity! * 1.45), 0.5), w: 0.055, h: 0.055, spread: 0.05 },
    rim: { dir: new Vector3(-0.9, 0.55, -0.25).normalize(), color: col('#cfe0ff', 0.7), w: 0.4, h: 0.5, spread: 0.3 },
    exposure: 0.9,
    // The game's camera never turns (azimuth 45 degrees), so this one may stand next to it.
    face: { dir: new Vector3(0.95, 0.42, 0.62).normalize(), color: col('#ffe9e0', 0.62) },
    backdrop: [col(p.fog, 0.8), col(p.sky, 0.7)],
    floor: col(look.asphalt!, 0.9),
    bloom: 0.04,
    cyclorama: false,
    rimFloor: 0,
    rimHair: 0.8,
    ember: 0.35,
  };
}
function night(): Rig {
  const p = timeOfDay.night;
  const moon = new Vector3().setFromSphericalCoords(1, p.polar, p.azimuth);
  return {
    name: 'night',
    yaw: Math.PI / 4 - 0.42,
    sky: col('#3f5190', 0.5),
    horizon: col(p.fog, 0.85),
    ground: col('#2a2438', 0.5),
    boxes: [
      box(new Vector3(-1, 0.3, 0.7).normalize(), 0.14, 0.3, col('#ffc88c', 2.8), 0.06), // lit window
      box(new Vector3(0.9, 0.5, -0.1).normalize(), 0.7, 0.4, col('#6f8cff', 0.6), 0.2),
    ],
    // A street lamp is what lights figures at night in level 4 (the light field); the moon is the edge.
    key: { dir: new Vector3(0.1, 1.05, 0.95).normalize(), color: col('#ffe0c0', 1.2), w: 0.09, h: 0.09, spread: 0.09 },
    rim: { dir: moon, color: col(p.sun, 1.5), w: 0.1, h: 0.1, spread: 0.06 },
    exposure: 0.95,
    face: { dir: new Vector3(0.95, 0.42, 0.62).normalize(), color: col('#c9ccff', 0.3) },
    backdrop: [col(p.fog, 0.7), col(p.sky, 0.9)],
    floor: col('#4d4d5c', 0.8),
    bloom: 0.1,
    cyclorama: false,
    rimFloor: 0.7,
    rimHair: 0.7,
    ember: 2.3,
  };
}
/** White from everywhere, for the colour check: a matte surface should come back as painted. */
function flat(): Rig {
  const white = col('#ffffff');
  return {
    name: 'flat', yaw: 0, sky: white, horizon: white, ground: white, boxes: [],
    key: { dir: at(38, 42), color: col('#000000'), w: 0.3, h: 0.3, spread: 0.1 },
    rim: { dir: at(-148, 36), color: col('#000000'), w: 0.3, h: 0.3, spread: 0.1 },
    exposure: 1, face: { dir: at(0, 0), color: col('#000000') }, backdrop: [col('#808080'), col('#808080')], floor: col('#808080'), bloom: 0, cyclorama: true, rimFloor: 0,
  };
}
export const rigs = { studio, day, night, flat };
export type RigName = keyof typeof rigs;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Fill light only: key and rim are lights with shadows. */
function radiance(r: Rig, d: Vector3, out: Color) {
  out.copy(r.ground).lerp(r.horizon, smooth(-0.35, 0.05, d.y)).lerp(r.sky, smooth(0, 0.7, d.y));
  for (const b of r.boxes) {
    const f = d.dot(b.dir);
    if (f <= 0.05) continue;
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), b.dir).normalize(),
      up = new Vector3().crossVectors(b.dir, right);
    const m =
      smooth(b.w + b.soft, b.w - b.soft, Math.abs(d.dot(right) / f)) * smooth(b.h + b.soft, b.h - b.soft, Math.abs(d.dot(up) / f));
    out.r += b.color.r * m;
    out.g += b.color.g * m;
    out.b += b.color.b * m;
  }
  return out;
}
export const shBasis = (d: Vector3) => [
  0.282095,
  0.488603 * d.y,
  0.488603 * d.z,
  0.488603 * d.x,
  1.092548 * d.x * d.y,
  1.092548 * d.y * d.z,
  0.315392 * (3 * d.z * d.z - 1),
  1.092548 * d.x * d.z,
  0.546274 * (d.x * d.x - d.y * d.y),
];
/** Nine colours; the cosine lobe and 1/pi are folded in, so albedo times the sum is the reflected light. */
export function harmonics(r: Rig): Vector3[] {
  const sh = Array.from({ length: 9 }, () => new Vector3()),
    n = 4000,
    d = new Vector3(),
    c = new Color();
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n,
      s = Math.sqrt(1 - y * y),
      a = i * 2.399963;
    d.set(Math.cos(a) * s, y, Math.sin(a) * s);
    radiance(r, d, c);
    shBasis(d).forEach((b, k) => {
      const w = (b * 4 * Math.PI) / n;
      sh[k].x += c.r * w;
      sh[k].y += c.g * w;
      sh[k].z += c.b * w;
    });
  }
  const lobe = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25];
  sh.forEach((v, k) => v.multiplyScalar(lobe[k]));
  return sh;
}
