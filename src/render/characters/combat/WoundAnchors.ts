import type { BufferGeometry, InterleavedBufferAttribute } from 'three/webgpu';
import type { CrowdClip, WoundFrame, WoundPartBounds } from '../../assets/crowd';

type VertexAttribute = BufferGeometry['attributes'][string];

/** Joint-local surface bounds of this part's dominant skin vertices, in model units. */
function surfaceBounds(
  positions: VertexAttribute,
  parts: VertexAttribute,
  skin: VertexAttribute | InterleavedBufferAttribute,
  bind: ArrayLike<number>,
  part: number,
  out: { min: number[]; max: number[] },
) {
  out.min[0] = out.min[1] = out.min[2] = Infinity;
  out.max[0] = out.max[1] = out.max[2] = -Infinity;
  for (let i = 0; i < positions.count; i++) {
    if (Math.floor(parts.getX(i)) !== part) continue;
    // A vertex's dominant influence is the part surface the wound should sit on.
    const weight = 1 - (skin.getY(i) + skin.getZ(i) + (skin.getW(i) % 1));
    if (weight < 0.5) continue;
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i);
    const points = [
      bind[0] * x + bind[4] * y + bind[8] * z + bind[12],
      bind[1] * x + bind[5] * y + bind[9] * z + bind[13],
      bind[2] * x + bind[6] * y + bind[10] * z + bind[14],
    ];
    for (let axis = 0; axis < 3; axis++) {
      if (points[axis] < out.min[axis]) out.min[axis] = points[axis];
      if (points[axis] > out.max[axis]) out.max[axis] = points[axis];
    }
  }
  return Number.isFinite(out.min[0]);
}

/** Share of the figure's height a part's skin must span to carry wounds. */
const leastSurface = 0.03;

/** Measure each joint's actual skin surface from a loaded crowd bake, in that joint's rest space.
 * Wounds use these bounds to sit on the mesh and scale with the figure instead of the 1.8 m capsule. */
export function measureWoundFrame(geometry: BufferGeometry, clip: CrowdClip): WoundFrame | undefined {
  if (!clip.binds) return undefined;
  const positions = geometry.getAttribute('position'),
    parts = geometry.getAttribute('_parts') ?? geometry.getAttribute('_part_index'),
    skin = geometry.getAttribute('_skin');
  if (!positions || !parts || !skin) return undefined;
  geometry.computeBoundingBox();
  let minY = Infinity,
    maxY = -Infinity;
  const box = geometry.boundingBox;
  if (box) {
    minY = box.min.y;
    maxY = box.max.y;
  } else for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const height = maxY - minY;
  if (!(height > 0) || !Number.isFinite(height)) return undefined;
  const measured = { min: [0, 0, 0], max: [0, 0, 0] },
    surfaces: Record<string, WoundPartBounds> = {};
  for (let part = 0; part < clip.parts.length; part++) {
    const bind = clip.binds.subarray(part * 16, (part + 1) * 16);
    if (!surfaceBounds(positions, parts, skin, bind, part, measured)) continue;
    // One or two stray vertices are no skin to wound: the patch would shrink to nothing there.
    if (Math.max(...measured.max.map((v, axis) => v - measured.min[axis])) < leastSurface * height) continue;
    surfaces[clip.parts[part]] = {
      min: [measured.min[0], measured.min[1], measured.min[2]],
      max: [measured.max[0], measured.max[1], measured.max[2]],
    };
  }
  return { height, parts: surfaces };
}
