import { type BufferGeometry, Matrix4, Ray, Triangle, Vector2, Vector3 } from 'three';
import bands from '../../src/render/characters/faceBands.json' with { type: 'json' };
import landmarks from '../../src/render/characters/emotion/infectedLandmarks.json' with { type: 'json' };

type Rows = Record<string, number[] | undefined>;
const bandRows = bands as Rows,
  fitRows = landmarks as Rows;

/** The head as the infected face shader sees it: the drawn surface in front of both irises and the mouth, in face units
 * (`x` towards the viewer, one unit is half the distance between the eyes), and how far a vertex follows the chin. */
export function paintedFace(id: string, lod: string, geometry: BufferGeometry, clip: { parts: readonly string[]; binds?: ArrayLike<number> }) {
  const fit = (fitRows[`${id}:${lod}`] ?? fitRows[id])!,
    band = (bandRows[`${id}:${lod}`] ?? bandRows[id])!;
  const [x, y, z, span, dx, drop, width, gap] = fit;
  const head = clip.parts.indexOf('head');
  const frame = new Matrix4()
    .makeScale(1 / span, 1 / span, 1 / span)
    .multiply(new Matrix4().makeTranslation(-x, -y, -z))
    .multiply(new Matrix4().makeRotationZ(-band[1] - (band[4] ?? 0)))
    .multiply(new Matrix4().fromArray(clip.binds!, head * 16));
  const { position, uv, _part_index: part } = geometry.attributes;
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(frame));
  const index = geometry.index!;
  /** The foremost point of the head seen from the front, with its texture coordinate. */
  const surface = (height: number, side: number) => {
    const ray = new Ray(new Vector3(99, height, side), new Vector3(-1, 0, 0)),
      hit = new Vector3();
    const front = { depth: -Infinity, uv: new Vector2() };
    for (let t = 0; t < index.count; t += 3) {
      const face = [0, 1, 2].map(k => index.getX(t + k));
      if (face.some(i => part.getX(i) !== head)) continue;
      const [a, b, c] = face.map(i => points[i]);
      if (!ray.intersectTriangle(a, b, c, false, hit) || hit.x <= front.depth) continue;
      const [ua, ub, uc] = face.map(i => new Vector2(uv.getX(i), uv.getY(i)));
      front.depth = hit.x;
      Triangle.getInterpolation(hit, a, b, c, ua, ub, uc, front.uv);
    }
    return front;
  };
  const ease = (v: number, from: number, to: number) => {
    const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  let chin = 0;
  points.forEach((p, i) => {
    if (part.getX(i) !== head) return;
    const lip = ((p.y + drop / span) * span) / gap;
    chin = Math.max(chin, (1 - ease(lip, -0.75, 0.65)) * ease(p.x, -1.7, -0.35) * (1 - ease(Math.abs(p.z), 0.9, 1.9)));
  });
  return {
    /** Head surface in bind space to face units. */
    frame,
    /** Positive: the shader paints eyes and mouth. Negative: the figure brings its own. */
    drawn: width > 0,
    /** Paint further back than this is not drawn. */
    depth: (fit[10] ?? 0) > 0 ? -0.95 : -1.65,
    eyes: [surface(0, 1), surface(0, -1)],
    /** A row of points down the middle of the mouth, from the upper to the lower lip. */
    mouth: [0.6, 0.3, 0, -0.3, -0.6].map(k => surface((k * gap - drop) / span, dx / span)),
    chin,
  };
}
