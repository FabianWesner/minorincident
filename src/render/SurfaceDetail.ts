import type { Node } from 'three/webgpu';
import { Fn, If, cos, float, max, min, mix, positionWorld, sin, vec2 } from 'three/tsl';
import type { PaletteToken } from '../data/palette';
import type { LookUniforms } from './LookUniforms';

// World-space detail is continuous across merged slabs and district seams, with no texture download.
const hash = Fn(([p]: [Node<'vec2'>]) =>
  sin(p.dot(vec2(127.1, 311.7)))
    .mul(43758.5453)
    .fract(),
);
export const noise = Fn(([p]: [Node<'vec2'>]) => {
  const cell = p.floor(),
    f = p.fract(),
    t = f.mul(f).mul(float(3).sub(f.mul(2)));
  return mix(mix(hash(cell), hash(cell.add(vec2(1, 0))), t.x), mix(hash(cell.add(vec2(0, 1))), hash(cell.add(vec2(1, 1))), t.x), t.y);
});
/** Night presets disable cloud shadows. Keep the crossed sine field out
 * of that draw while retaining the exact authored field when enabled. */
export const cloudShadowMask = Fn(({ strength, point }: { strength: Node<'float'>; point: Node<'vec2'> }) => {
  const cloud = float(0).toVar();
  If(strength.greaterThan(0), () => {
    const field = point.x
      .add(point.y.mul(0.7).sin().mul(1.3))
      .sin()
      .mul(point.y.mul(0.9).add(point.x.mul(0.6).add(1.7).sin().mul(1.1)).sin());
    cloud.assign(field.smoothstep(0, 0.55).mul(strength));
  });
  return cloud;
});
/** Zero coverage is the common world/crowd case. Avoid computing three smooth
 * derivative-based splats that would then be multiplied by zero. */
export const bloodSplatMask = Fn(({ coverage, point }: { coverage: Node<'float'>; point: Node<'vec2'> }) => {
  const blood = float(0).toVar();
  If(coverage.greaterThan(0), () => {
    const radius = coverage.clamp(0, 1).sqrt().mul(0.09).add(0.02);
    const splat = (y: number, z: number, size: number) => {
      const distance = point.sub(vec2(y, z)).mul(vec2(1, 1.3)).length();
      const edge = distance.fwidth().mul(1.5).max(0.006);
      return distance.smoothstep(radius.mul(size), radius.mul(size).add(edge)).oneMinus();
    };
    blood.assign(max(max(splat(0.07, 0.09, 1), splat(-0.1, -0.06, 0.7)), splat(-0.16, 0.15, 0.5)));
  });
  return blood;
});
export function surfaceDetail(token: PaletteToken, base: Node<'vec3'>, look: LookUniforms['nodes']): Node<'vec3'> {
  const p = positionWorld.xz;
  if (token === 'asphalt') {
    const grain = hash(p.mul(90).floor()).sub(0.5).mul(0.09);
    const patch = noise(p.mul(0.7)).sub(0.5).mul(0.18);
    // A few resurfaced rectangles, with dark sealed edges and a different aggregate shade.
    const patchCell = p.div(6).floor(),
      patchUv = p.div(6).fract();
    const patchCenter = vec2(hash(patchCell.add(13)), hash(patchCell.add(29)))
      .mul(0.4)
      .add(0.3);
    const patchAxes = patchUv.sub(patchCenter).abs().div(vec2(0.17, 0.105)),
      patchDistance = patchAxes.x.max(patchAxes.y);
    const repair = patchDistance
      .smoothstep(0.94, 1)
      .oneMinus()
      .mul(hash(patchCell.add(41)).smoothstep(0.55, 0.7));
    const seal = patchDistance.smoothstep(0.88, 0.94).mul(patchDistance.smoothstep(0.99, 1.025).oneMinus()).mul(repair);
    const repairShade = hash(patchCell.add(53)).sub(0.65).mul(0.3);
    // Short, angular fracture segments; seeded heading and length avoid regular loops/grids.
    const cell = p.div(3.2).floor(),
      local = p.div(3.2).fract().sub(0.5),
      angle = hash(cell).mul(Math.PI);
    const along = local.dot(vec2(cos(angle), sin(angle))),
      across = local.dot(vec2(sin(angle).negate(), cos(angle)));
    const jagged = sin(along.mul(48))
      .mul(0.009)
      .add(sin(along.mul(23)).mul(0.015));
    // Integrate the thin stroke over a two-pixel footprint. Point sampling a
    // 6–19 mm fracture let a subpixel line darken a whole pixel by 38%, creating
    // a false hard edge in bright practical pools. The effective stroke area
    // stays .008 in these coordinates (the original smooth .002..006 profile).
    const distance = across.add(jagged),
      pixel = distance.fwidth().mul(2).max(0.0001);
    const coverage = min(distance.add(pixel.mul(0.5)), float(0.004))
      .sub(max(distance.sub(pixel.mul(0.5)), float(-0.004)))
      .max(0)
      .div(pixel);
    const crack = coverage.mul(along.abs().smoothstep(0.28, 0.42).oneMinus()).mul(hash(cell.add(7)).smoothstep(0.4, 0.6));
    return mix(base, look.asphalt, 0.7).mul(
      float(1).add(grain).add(patch).add(repair.mul(repairShade)).sub(seal.mul(0.13)).sub(crack.mul(0.38)),
    );
  }
  if (token === 'sidewalk') {
    const tile = p.div(0.65),
      f = tile.fract().sub(0.5).abs(),
      edge = f.x.max(f.y).smoothstep(0.462, 0.49);
    const variation = hash(tile.floor()).sub(0.5).mul(0.1);
    return mix(base, look.sidewalk, 0.65).mul(float(1).add(variation).sub(edge.mul(0.2)));
  }
  if (token === 'grass' || token === 'foliage') {
    const variation = noise(p.mul(0.45))
      .sub(0.5)
      .mul(0.24)
      .add(noise(p.mul(5)).sub(0.5).mul(0.06));
    return mix(base, look[token], 0.6).mul(float(1).add(variation));
  }
  return base;
}
