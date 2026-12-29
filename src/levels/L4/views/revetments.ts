import type { StaticCollider } from '../../../content/districts/types';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

type SurveyBox = StaticCollider['aabb'];
const { brick, navy, khaki, khakiLight, tealDark, navySeam, leather, brass, windowGlow, foliage, schoolBusYellow, picketWhite } = palette;
const caps = [-1, 1];
const gatePierSpacing = 2.76;

function buildings(s: Sculpt, { min, max }: SurveyBox) {
  const w = max[0] - min[0],
    d = max[2] - min[2];
  const x = (max[0] + min[0]) / 2,
    z = (max[2] + min[2]) / 2,
    h = max[1];
  if (Math.min(w, d) < 0.16) {
    s.box(leather, [x, h / 2, z], [w, h, d]);
    return;
  }
  s.box(brick, [x, h / 2, z], [w, h, d]);
  s.box(khaki, [x, 0.294, z], [w + 0.057, 0.574, d + 0.068]);
  s.box(navy, [x, 0.586, z], [w + 0.089, 0.073, d + 0.107]);
  s.box(khakiLight, [x, h, z], [w + 0.116, 0.193, d + 0.122]);
  s.box(navySeam, [x, h + 0.123, z], [w + 0.143, 0.073, d + 0.15]);
  const along = w > d;
  const length = along ? w : d,
    width = along ? d : w;
  const count = Math.ceil(length / gatePierSpacing);
  for (let i = 0; i <= count; i++) {
    const u = (i / count - 0.5) * (length - 0.27);
    const px = x + (along ? u : 0),
      pz = z + (along ? 0 : u);
    s.box(brick, [px, h * 0.511, pz], along ? [0.307, h, width + 0.182] : [width + 0.182, h, 0.307]);
    s.box(khakiLight, [px, h + 0.184, pz], along ? [0.409, 0.158, width + 0.26] : [width + 0.26, 0.158, 0.409], 0.019);
    if (i > 0 && i < count) continue;
    s.box(navy, [px, 0.307, pz], along ? [0.375, 0.589, width + 0.307] : [width + 0.307, 0.589, 0.375]);
  }
  // Recessed green enamel cases on the ends facing the pavement.
  if (width < 1.17) return;
  for (const k of caps) {
    const face = k * (length / 2 + 0.065);
    const sign = (t: number, y: number, a: number, b: number, c: number, coat: string) => {
      s.box(coat, [x + (along ? face + k * t : 0), y, z + (along ? 0 : face + k * t)], along ? [c, b, a] : [a, b, c]);
    };
    const span = Math.min(width * 0.67, 1.43);
    sign(0, 1.756, span, 1.698, 0.187, tealDark);
    sign(0.108, 1.756, span - 0.139, 1.528, 0.063, khakiLight);
    sign(0.154, 2.214, span - 0.238, 0.306, 0.054, navy);
    for (let i = 0; i < 3; i++) sign(0.158, 1.893 - i * 0.182, span - 0.35 - 0.116 * i, 0.053, 0.041, leather);
    sign(0.159, 1.206, span - 0.24, 0.104, 0.04, brick);
    sign(0.022, 2.731, span + 0.139, 0.084, 0.428, navySeam);
    sign(0.125, 2.663, span - 0.12, 0.084, 0.18, windowGlow);
  }
}

function planting(s: Sculpt, x: number, z: number) {
  s.box(navy, [x, 0.217, z], [1.194, 0.296, 0.599], 0.044);
  s.box(khakiLight, [x, 0.342, z], [1.232, 0.105, 0.63], 0.024);
  s.box(leather, [x, 0.401, z], [1.11, 0.055, 0.548]);
  for (let i = 0; i < 10; i++) {
    const xp = x + Math.sin(i * 3.77) * 0.443,
      zp = z + Math.cos(i * 2.88) * 0.153;
    s.egg(i % 2 ? foliage : tealDark, [xp, 0.495, zp], [0.17, 0.155, 0.14], 6);
    s.egg([picketWhite, brick, schoolBusYellow][i % 3], [xp, 0.621, zp], [0.079, 0.077, 0.08], 5);
  }
}

function lakeside(s: Sculpt, { min, max }: SurveyBox) {
  const length = max[0] - min[0],
    z = (min[2] + max[2]) / 2;
  const spans = Math.ceil(length / 3.6);
  s.box(khaki, [0, 0.236, z], [length, 0.491, 0.494]);
  s.box(khakiLight, [0, 0.51, z], [length, 0.143, 0.574]);
  for (const y of [0.719, 0.996]) s.box(tealDark, [0, y, z], [length, 0.068, 0.084]);
  for (let i = 0; i <= spans; i++) {
    const x = min[0] + (i * length) / spans;
    s.box(tealDark, [x, 0.767, z], [0.186, 0.691, 0.199]);
    s.box(brass, [x, 1.089, z], [0.241, 0.129, 0.256], 0.02);
    if (i % 4 === 0) {
      s.box(navy, [x, 0.573, z], [0.599, 1.168, 0.611]);
      s.box(khakiLight, [x, 1.192, z], [0.695, 0.143, 0.702], 0.024);
      s.egg(windowGlow, [x, 1.436, z], [0.189, 0.216, 0.189], 8);
    }
  }
}

export function revetments(colliders: readonly StaticCollider[]) {
  const sections = new Map<string, Sculpt>();
  const span = 36;
  for (const { id, aabb } of colliders) {
    const [group, kind] = id.split(':');
    if (group !== 'dressing') continue;
    const { min, max } = aabb;
    const x = (min[0] + max[0]) / 2,
      z = (min[2] + max[2]) / 2;
    const key = Math.floor(x / span) + '/' + Math.floor(z / span);
    const s = sections.get(key) ?? new Sculpt();
    if (['party-wall', 'metro-back', 'row-end'].includes(kind)) buildings(s, aabb);
    else if (kind === 'lake-wall') lakeside(s, aabb);
    else if (kind === 'planter') planting(s, x, z);
    else if (kind === 'trash-bag') {
      s.egg(navySeam, [x, 0.213, z], [0.236, 0.209, 0.211], 8);
      s.egg(navy, [x + 0.041, 0.408, z], [0.083, 0.062, 0.087], 5);
    } else continue;
    sections.set(key, s);
  }
  return sections.values();
}
