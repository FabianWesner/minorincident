import type { Node } from 'three/webgpu';
import { mix, positionGeometry, positionWorld, varying, vec2, vec3 } from 'three/tsl';
import { noise } from '../SurfaceDetail';
import type { LookUniforms } from '../LookUniforms';

// Match the roots on the moving blades to the colour of the underlying grass.
// Calculate the variation per vertex. A small patch leans and catches light as one.
export function shoots(look: LookUniforms['nodes'], tip: Node<'float'>) {
  const p = positionGeometry.xz;
  const shade = noise(p.mul(0.75));
  const tuft = noise(p.mul(3.2));
  const patch = shade.mul(0.74).add(tuft.mul(0.26));
  const value = tip.mul(0.74).add(tuft.mul(0.182)).add(0.17);
  const blade = mix(look.grassRoot, look.grassTip, value);
  const color = varying(blade.mul(mix(vec3(0.53, 0.88, 1.24), vec3(1.29, 1.05, 0.61), patch)));
  const reach = tip.mul(tuft.mul(0.07).add(0.021));
  return { color, height: tuft.mul(0.54).add(0.36), lean: vec2(reach, reach.mul(shade.sub(0.5))) };
}

// Small fan-shaped marks on the mown areas. A single cell carries two or
// three strokes, fading to the ground tint when they are less than one pixel.
export function stubble() {
  const uv = positionWorld.xz.mul(vec2(3.74, 3.17));
  const seed = uv.floor().dot(vec2(0.347, 0.648));
  const jitter = (n: number) => seed.mul(n).sin().mul(193.47).fract().mul(2).sub(1);
  const a = jitter(10.73),
    b = jitter(6.13);
  const p = uv.fract().sub(0.5).sub(vec2(a, b).mul(0.192));
  const h = p.y.mul(2.42).add(0.5);
  const k = h.saturate();
  const x = p.x.add(k.mul(b.mul(0.06)));
  const band = x.abs().min(x.abs().sub(k.mul(0.152)).abs());
  const mask = band
    .smoothstep(k.mul(-0.027).add(0.037), k.mul(-0.027).add(0.077))
    .oneMinus()
    .mul(h.smoothstep(-0.071, 0.12))
    .mul(h.smoothstep(0.69, 1).oneMinus());
  const amount = mask.mul(a.add(b).smoothstep(0.25, 1.1));
  const pixel = uv.fwidth();
  const fade = pixel.x.max(pixel.y).smoothstep(0.09, 0.24).oneMinus();
  return amount.mul(k.mul(0.67).sub(0.305)).mul(fade).add(1);
}
