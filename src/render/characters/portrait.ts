import { float, int, luminance, mix, positionView, vec2, vec3, vec4 } from 'three/tsl';
import type { Node, TextureNode } from 'three/webgpu';
import { appearanceSample } from '../../data/crowdAppearance';
import { portraitTones } from './CrowdAppearance';

const outfit = { hair: 39, top: 50, lightTop: 60, trousers: 100, cap: 110 } as const;

// Figures with `paintedTints` multiply their paint instead of replacing it, so
// the painted detail stays and several seeds keep the authored colours.
const painted = { hair: 44, cloth: 120 } as const;
type Tint = readonly [number, number, number];
const own: Tint = [1, 1, 1];
const hairTints: readonly Tint[] = [own, [0.4, 0.5, 0.6], own, [1.3, 0.6, 0.45], [1.5, 2.1, 1.5], [1.05, 2.1, 3.4], [0.2, 0.26, 0.34], [0.75, 0.85, 0.75]];
const clothTints: readonly Tint[] = [[0.45, 0.95, 1.35], own, [0.35, 0.7, 1.45], [1.7, 1.55, 0.7], [0.6, 1.6, 0.9], [0.45, 0.65, 0.7], own, [1.9, 2.1, 1.55]];
const pickTint = (tints: readonly Tint[], index: Node<'float'>) => {
  let tint: Node<'vec3'> = vec3(...tints[0]);
  for (let i = 1; i < tints.length; i++) tint = index.equal(i).select(vec3(...tints[i]), tint);
  return tint;
};

// Six tone choices, eight hair colours and three badges and optional freckles fit
// exactly in the previously unused fourth component of the instance tint.
export function portraitCode(entity: number): number {
  const tone = appearanceSample(entity, 0) % 6;
  const hair = appearanceSample(entity, 1) % 8;
  const badge = appearanceSample(entity, 2) % 3;
  const freckles = appearanceSample(entity, 3) % 2;
  return tone + 6 * (hair + 8 * (badge + 3 * freckles));
}

/** The iris occupies the high end of alpha, above the helmet thread. */
export function irisEmission(a: Node<'float'>) {
  return a.smoothstep(0.91, 0.99);
}

/** Implicit gradients can cross a UV island at a chart boundary. Use the
 * base image at arm's length and let the normal mip chain take over outside.
 * Resolve each label before bilinear filtering so a collar never turns into
 * an unrelated palette entry halfway between skin and cloth. */
export function portraitSurface(atlas: TextureNode, uv: Node<'vec2'>) {
  const size = vec2(atlas.size(int(0)) as unknown as Node<'ivec2'>);
  const pixel = uv.mul(size).sub(0.5);
  const centre = pixel.floor().add(0.5);
  const sample = (x: number, y: number) => atlas.sample(centre.add(vec2(x, y)).div(size)).level(float(0)).a;
  const labels = vec4(sample(0, 0), sample(1, 0), sample(0, 1), sample(1, 1)).mul(255).round();
  const f = pixel.fract();
  const weights = vec4(f.x.oneMinus(), f.x, f.x.oneMinus(), f.x).mul(vec4(f.y.oneMinus(), f.y.oneMinus(), f.y, f.y));
  const coverage = (label: number) => labels.sub(label).abs().oneMinus().max(0).dot(weights);
  const rgb = mix(atlas.level(float(0)).rgb, atlas.rgb, positionView.z.negate().smoothstep(3, 6));
  return { rgb, coverage };
}

/** Opaque region codes from tools/assets/portrait_regions.py. Neutral texels
 * (including fixed identities) stay at 128. Read at texel centres, independently of RGB. */
export function portraitColor(
  rgb: Node<'vec3'>,
  alpha: Node<'float'>,
  variant: Node<'vec4'>,
  sick: Node<'float'>,
  numberedHelmet = false,
  coverage?: ReturnType<typeof portraitSurface>['coverage'],
  paintedTints = false,
) {
  const region = alpha.mul(255).round();
  const is = coverage ?? ((label: number) => region.equal(label).select(1, 0));
  const code = variant.w.mod(512);
  const badge = code.div(48).floor().mod(3);
  const { hair, skin, pallor, shirt, trousers, cap } = portraitTones(variant, region.equal(outfit.hair));
  const light = luminance(rgb);
  // Turned residents already have green paint in the lower atlas panel. Use its shading
  // only, so both converted and native skin take their hue from infectedSkinTones.
  const face = mix(
    skin.mul(light.mul(1.35).add(0.47).clamp(0.53, 1.34)),
    pallor.mul(light.mul(1.35).add(0.42).clamp(0.45, 1.05)),
    sick,
  );
  // Resist isolated flesh labels on cool collars and dark facial hair.
  // Leave the authored shadows visible through the complexion.
  // Passenger colour comes directly from a texture.rgb view. Avoid .xyz.x
  // and .xyz.z reads that fail Metal pipeline compilation.
  const warmth = rgb.dot(vec3(1, 0, -1)).smoothstep(0.012, 0.11);
  const confidence = mix(warmth.mul(light.smoothstep(0.035, 0.12)).mul(0.82), 1, sick);
  const dyed = mix(rgb, face, is(82).mul(confidence));
  // Keep the original folds and seams. White knit and yellow fleece have
  // a brighter reference than a polo, denim or the crown of a cap.
  const top = is(outfit.top),
    knit = is(outfit.lightTop),
    denim = is(outfit.trousers),
    hat = is(outfit.cap);
  const shade = (reference: number) => light.div(reference).clamp(0.24, 1.85);
  const cloth = shirt.mul(top.mul(shade(0.2)).add(knit.mul(shade(0.55)))).add(trousers.mul(denim).add(cap.mul(hat)).mul(shade(0.075)));
  const dressed = dyed.mul(top.add(knit).add(denim).add(hat).oneMinus()).add(cloth.mul(sick.mul(-0.3).add(1)));
  const strands = hair.mul(light.mul(3.2).add(0.58).clamp(0.55, 1.65));
  const trim = badge.equal(0).select(vec3(1.25, 0.78, 0.62), badge.equal(1).select(vec3(0.58, 0.93, 1.5), vec3(1.1, 1.1, 0.94)));
  const freckles = code.div(144).floor().mul(is(12)).mul(0.65);
  const base = mix(dressed, strands, is(38).add(is(outfit.hair)).mul(0.78))
    .mul(mix(vec3(1), trim, is(162)))
    .mul(freckles.oneMinus());
  if (paintedTints) {
    const hairTint = pickTint(hairTints, code.div(6).floor().mod(8)),
      clothTint = pickTint(clothTints, variant.z.div(2).floor().mod(8));
    return base.mul(mix(vec3(1), hairTint, is(painted.hair))).mul(mix(vec3(1), clothTint, is(painted.cloth)));
  }
  if (!numberedHelmet) return base;
  const thread = badge.equal(1).select(is(198).max(is(230)), is(214).max(is(230)));
  const patch = mix(vec3(0.048, 0.019, 0.013), vec3(1, 0.89, 0.64), thread);
  return mix(base, patch, region.greaterThanEqual(182).and(region.lessThanEqual(230)).and(badge.notEqual(0)).select(1, 0));
}
