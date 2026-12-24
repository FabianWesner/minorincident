import { float, int, luminance, mix, positionView, vec2, vec3, vec4 } from 'three/tsl';
import type { Node, TextureNode } from 'three/webgpu';
import { appearanceSample } from '../../data/crowdAppearance';
import { portraitTones } from './CrowdAppearance';

// Labels of the residents' wardrobe, written by tools/assets/wardrobe_labels.py: sixteen per garment, one for each step of the
// paint's own brightness, so dark and pale cloth both come out in the person's tone.
const outfit = { top: 1, trousers: 2, cap: 3, hair: 4 } as const;
const paintBrightness = (label: Node<'float'>) => label.mod(16).mul(0.375).exp2().mul(0.012);
/** Living skin that takes the person's complexion. */
const complexion = 88;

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
  const garment = (band: number) => labels.div(16).floor().sub(band).abs().oneMinus().max(0).dot(weights);
  return { rgb, coverage, garment };
}

/** Clothes, caps and hair of a resident: the moving mouth and brows never belong on them. */
export const wornLabel = (alpha: Node<'float'>) => {
  const band = alpha.mul(255).round().div(16).floor();
  return band.greaterThanEqual(outfit.top).and(band.lessThanEqual(outfit.hair));
};

/** How a lid or lip drawn over this texel differs from the painted skin of the figure. */
export function complexionTint(alpha: Node<'float'>, variant: Node<'vec4'>, dyed: Node<'float'> = float(1)) {
  return mix(vec3(1), portraitTones(variant).complexion, alpha.mul(255).round().equal(complexion).select(dyed, 0));
}

/** A resident's paint in the person's own colours. `dyed` 0 keeps the clothes, hair and skin of the target picture.
 * Read the labels at texel centres, independently of RGB: `surface` does so for the four around a pixel. */
export function residentColor(
  rgb: Node<'vec3'>,
  alpha: Node<'float'>,
  variant: Node<'vec4'>,
  sick: Node<'float'>,
  surface?: Pick<ReturnType<typeof portraitSurface>, 'coverage' | 'garment'>,
  dyed: Node<'float'> = float(1),
) {
  const label = alpha.mul(255).round();
  const is = surface?.coverage ?? ((code: number) => label.equal(code).select(1, 0)),
    worn = surface?.garment ?? ((band: number) => label.div(16).floor().equal(band).select(1, 0));
  const tones = portraitTones(variant);
  const light = luminance(rgb);
  // Whites of the eyes, teeth and pale irises lie inside the skin: only what is as warm as flesh takes the complexion.
  const warm = rgb.dot(vec3(1, 0, -1)).div(rgb.dot(vec3(1, 0, 0)).max(0.01)).smoothstep(0.3, 0.55);
  const living = rgb.mul(mix(vec3(1), tones.complexion, is(complexion).mul(warm).mul(dyed)));
  const top = worn(outfit.top),
    trousers = worn(outfit.trousers),
    cap = worn(outfit.cap),
    hair = worn(outfit.hair);
  const cloth = tones.shirt.mul(top).add(tones.trousers.mul(trousers)).add(tones.cap.mul(cap)).mul(sick.mul(-0.3).add(1)).add(tones.hair.mul(hair));
  // Folds, seams and strands are the paint's own, measured against what this garment is painted with.
  const shade = light.div(paintBrightness(label)).clamp(0.2, 1.7);
  const dressed = living.mul(top.add(trousers).add(cap).add(hair).mul(dyed).oneMinus()).add(cloth.mul(shade).mul(dyed));
  return mix(dressed, pallid(tones.pallor, light), is(turnedSkin));
}

/** Turned skin is painted green already. Its shading alone counts: the hue comes from infectedSkinTones. */
const turnedSkin = 82;
const pallid = (pallor: Node<'vec3'>, light: Node<'float'>) => pallor.mul(light.mul(1.35).add(0.42).clamp(0.45, 1.05));

/** Opaque region codes from tools/assets/portrait_regions.py for the infected with a paint of their own. Neutral texels
 * (including fixed identities) stay at 128. Read at texel centres, independently of RGB. */
export function portraitColor(
  rgb: Node<'vec3'>,
  alpha: Node<'float'>,
  variant: Node<'vec4'>,
  coverage?: ReturnType<typeof portraitSurface>['coverage'],
  paintedTints = false,
) {
  const region = alpha.mul(255).round();
  const is = coverage ?? ((label: number) => region.equal(label).select(1, 0));
  const code = variant.w.mod(512);
  const badge = code.div(48).floor().mod(3);
  const { portraitHair, pallor } = portraitTones(variant);
  const light = luminance(rgb);
  const strands = portraitHair.mul(light.mul(3.2).add(0.58).clamp(0.55, 1.65));
  const trim = badge.equal(0).select(vec3(1.25, 0.78, 0.62), badge.equal(1).select(vec3(0.58, 0.93, 1.5), vec3(1.1, 1.1, 0.94)));
  const base = mix(mix(rgb, pallid(pallor, light), is(turnedSkin)), strands, is(38).mul(0.78)).mul(mix(vec3(1), trim, is(162)));
  if (paintedTints) {
    const hairTint = pickTint(hairTints, code.div(6).floor().mod(8)),
      clothTint = pickTint(clothTints, variant.z.div(2).floor().mod(8));
    return base.mul(mix(vec3(1), hairTint, is(painted.hair))).mul(mix(vec3(1), clothTint, is(painted.cloth)));
  }
  return base;
}
