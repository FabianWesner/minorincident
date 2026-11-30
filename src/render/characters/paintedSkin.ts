import type { Node } from 'three/webgpu';
import { crowdPaintedSkinRegion } from './CrowdAppearance';

/** Infection follows the sampled skin paint, rather than the triangles that happened to sample it at export. */
export function paintedSkinMask(texel: Node<'vec4'>) {
  const exposed = crowdPaintedSkinRegion();
  const r = texel.r.max(0.001),
    green = texel.g.div(r),
    blue = texel.b.div(r);
  return exposed
    .mul(r.smoothstep(0.09, 0.18))
    .mul(green.smoothstep(0.18, 0.3))
    .mul(green.smoothstep(0.95, 0.78))
    .mul(blue.smoothstep(0.06, 0.14))
    .mul(blue.smoothstep(0.98, 0.8));
}
