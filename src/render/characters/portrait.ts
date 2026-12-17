import { luminance, mix, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { appearanceSample } from '../../data/crowdAppearance';
import { portraitTones } from './CrowdAppearance';

const outfit = { hair: 39, top: 50, lightTop: 60, trousers: 100, cap: 110 } as const;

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

/** Opaque region codes from tools/assets/portrait_regions.py. Neutral texels
 * (including fixed identities) stay at 128. Read at texel centres, independently of RGB. */
export function portraitColor(rgb: Node<'vec3'>, alpha: Node<'float'>, variant: Node<'vec4'>, sick: Node<'float'>, numberedHelmet = false) {
  const region = alpha.mul(255).round();
  const is = (label: number) => region.equal(label).select(1, 0);
  const code = variant.w.mod(512);
  const badge = code.div(48).floor().mod(3);
  const { hair, skin, pallor, shirt, trousers, cap } = portraitTones(variant, region.equal(outfit.hair));
  const light = luminance(rgb);
  const face = mix(skin, pallor, sick).mul(light.mul(1.35).add(0.47).clamp(0.53, 1.34));
  // Resist isolated flesh labels on cool collars and dark facial hair.
  // Leave the authored shadows visible through the complexion.
  const warmth = rgb.r.sub(rgb.b).smoothstep(0.012, 0.11);
  const confidence = mix(warmth.mul(light.smoothstep(0.035, 0.12)), 0.54, sick);
  const dyed = mix(rgb, face, is(82).mul(confidence).mul(0.82));
  // Keep the original folds and seams. White knit and yellow fleece have
  // a brighter reference than a polo, denim or the crown of a cap.
  const top = is(outfit.top).max(is(outfit.lightTop));
  const fabric = mix(mix(trousers, cap, is(outfit.cap)), shirt, top);
  const reference = region.equal(outfit.lightTop).select(0.55, region.equal(outfit.top).select(0.2, 0.075));
  const cloth = fabric.mul(light.div(reference).clamp(0.24, 1.85)).mul(sick.mul(-0.3).add(1));
  const dressed = mix(dyed, cloth, top.max(is(outfit.trousers)).max(is(outfit.cap)));
  const strands = hair.mul(light.mul(3.2).add(0.58).clamp(0.55, 1.65));
  const trim = badge.equal(0).select(vec3(1.25, 0.78, 0.62), badge.equal(1).select(vec3(0.58, 0.93, 1.5), vec3(1.1, 1.1, 0.94)));
  const freckles = code.div(144).floor().mul(is(12)).mul(0.65);
  const base = mix(dressed, strands, is(38).max(is(outfit.hair)).mul(0.92))
    .mul(mix(vec3(1), trim, is(162)))
    .mul(freckles.oneMinus());
  if (!numberedHelmet) return base;
  const thread = badge.equal(1).select(is(198).max(is(230)), is(214).max(is(230)));
  const patch = mix(vec3(0.048, 0.019, 0.013), vec3(1, 0.89, 0.64), thread);
  return mix(base, patch, region.greaterThanEqual(182).and(region.lessThanEqual(230)).and(badge.notEqual(0)).select(1, 0));
}
