import { assetView } from '../../assets/viewTraits';
import { type BufferGeometry, Uint8BufferAttribute } from 'three';
import {
  attribute,
  cameraPosition,
  normalWorld,
  normalGeometry,
  positionWorld,
  positionGeometry,
  reflect,
  mix,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { paletteTokens } from '../../data/palette';
import type { Materials } from '../Materials';

const panes = paletteTokens.map(token => ['uiDark', 'navy', 'navySeam', 'pantsDark', 'asphalt', 'backpackTeal'].includes(token));

/** Select just the broad pieces of glazing. The nearest bakes quantize
 * their colors into the same palette as the rubber gaskets. Check each
 * triangle against the measured glass openings before adding reflections. */
export function carFinish(id: string, geometry: BufferGeometry) {
  const car = assetView(id)?.carProfileM;
  const index = geometry.index;
  const { position: p, _palette, _surface } = geometry.attributes;
  if (!car || !index || !_surface || !_palette) return false;
  const [rear, front, axle, , sill, eave] = car;
  // A long door may span both axles. Interpolating a radial offset
  // would stamp a third hub mid-door. Store both centres and radius
  // intact. The fourth byte has room for 192 levels of glass height.
  const tag = new Uint8Array(4 * p.count);
  const u = Math.round(-rear * 128),
    v = Math.round(front * 128),
    r = Math.round(axle * 384);
  for (let i = 0; i < p.count; i++) {
    tag[4 * i + 1] = u;
    tag[4 * i + 2] = v;
    tag[4 * i + 3] = r;
  }
  const height = (i: number) => 64 + Math.min(191, Math.max(0, Math.round(((p.getY(i) - sill) / (eave - sill)) * 191)));
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if (p.getY(a) < sill - 0.024 || p.getY(a) > eave + 0.025 || !panes[_palette.getX(a)]) continue;
    const b = index.getX(i + 1),
      c = index.getX(i + 2);
    const y0 = Math.min(p.getY(a), p.getY(b), p.getY(c)),
      y1 = Math.max(p.getY(a), p.getY(b), p.getY(c));
    if (y0 < sill - 0.024 || y1 > eave + 0.025 || y1 - y0 < (eave - sill) * 0.48) continue;
    const dx = Math.max(p.getX(a), p.getX(b), p.getX(c)) - Math.min(p.getX(a), p.getX(b), p.getX(c));
    const dz = Math.max(p.getZ(a), p.getZ(b), p.getZ(c)) - Math.min(p.getZ(a), p.getZ(b), p.getZ(c));
    if (dz < 0.76 && dx < 0.486) continue;
    if (_surface.getX(a) !== 1 || _surface.getX(b) !== 1 || _surface.getX(c) !== 1) continue;
    if (p.getX(a) < 0.46 && eave > 2.3) continue;
    tag[a * 4] = height(a);
    tag[b * 4] = height(b);
    tag[c * 4] = height(c);
  }
  geometry.setAttribute('_bodywork', new Uint8BufferAttribute(tag, 4, true));
  return true;
}

/** A cool sky over the warm facades. Reflection follows the lens. Close
 * to the glass the two headrests and the dash remain visible underneath.
 * The dark line beside each highlight suggests the edge of a roof. */
export function carMaterial(materials: Materials) {
  const part = attribute('_bodywork', 'vec4').mul(255);
  const height = part.x.sub(64).div(191);
  const paint = varying(materials.sample(attribute('_palette', 'float')));
  const local = positionGeometry;
  const view = cameraPosition.sub(positionWorld).normalize();
  const ray = reflect(view.negate(), normalWorld);
  const a = ray.x.mul(4.637).add(ray.z.mul(1.562)).add(positionWorld.x.mul(0.751)).add(positionWorld.z.mul(0.395));
  const sweep = a.sin().mul(0.147).add(ray.y.mul(0.297)).add(height);
  const sky = mix(vec3(0.084, 0.133, 0.244), vec3(0.245, 0.517, 0.678), sweep.smoothstep(0.367, 0.898));
  const streak = sweep.sub(0.636).abs().smoothstep(0.064, 0.091).oneMinus();
  const edge = sweep.sub(0.535).abs().smoothstep(0.009, 0.027).oneMinus();
  const glass = sky.add(vec3(0.385, 0.375, 0.29).mul(streak)).mul(edge.mul(-0.53).add(1));
  const front = normalGeometry.z.abs().lessThan(0.53);
  const seat = front.select(local.z.abs().sub(0.369), local.x.sub(0.183).mod(0.934).sub(0.471)).abs();
  const seatMask = seat.smoothstep(0.113, 0.169).oneMinus().mul(height.smoothstep(0.246, 0.383).oneMinus());
  const cabin = mix(vec3(0.04, 0.056, 0.099), glass, height.smoothstep(0.035, 0.653).mul(0.598).add(0.376)).mul(
    seatMask.mul(-0.663).add(1),
  );

  // Paint picks up a broad reflection instead of a single hard white dot.
  const roll = ray.y.add(a.sin().mul(0.061));
  const gleam = roll.sub(0.338).abs().smoothstep(0.036, 0.16).oneMinus();
  const gloss = paint
    .mul(roll.smoothstep(-0.3, 0.52).mul(0.23).add(0.844))
    .add(vec3(0.134, 0.137, 0.158).mul(gleam))
    .add(vec3(0.039, 0.071, 0.102).mul(roll.smoothstep(0.03, 0.85)));
  const body = mix(paint, gloss, local.y.smoothstep(0.377, 0.912).mul(attribute('_surface', 'float').min(1)));

  // Wheel coordinates stay centered as the sedan is scaled for a small plot.
  // Read the packed channels directly. Chained .yzw.x etc. fail Tint lowering on Metal.
  const axis = local.x.greaterThan(0).select(part.z, part.y.negate()).div(128);
  const delta = vec2(local.x.sub(axis), local.y).div(part.w.div(384)).sub(vec2(0, 1));
  const outer = local.z.abs().greaterThan(0.55);
  const r = delta.length();
  const wheel = outer.select(r.smoothstep(0.85, 1.005).oneMinus().mul(normalGeometry.z.abs().smoothstep(0.439, 0.885)), 0);
  const rim = r.sub(0.575).abs().smoothstep(0.021, 0.055).oneMinus();
  const badge = r.smoothstep(0.136, 0.172).oneMinus();
  const angle = delta.y.atan(delta.x.add(0.0001));
  const slot = angle.mul(9).cos().smoothstep(0.179, 0.82).mul(r.sub(0.398).abs().smoothstep(0.084, 0.149).oneMinus());
  const alloy = vec3(0.52, 0.611, 0.607)
    .mul(delta.y.add(0.57).max(0.097))
    .mul(slot.mul(-0.842).add(1))
    .add(vec3(0.815, 0.67, 0.475).mul(rim))
    .add(vec3(0.627, 0.456, 0.195).mul(badge));
  const tire = paint.mul(0.091).add(vec3(0.024, 0.026, 0.041));
  const metal = mix(alloy, tire, r.smoothstep(0.59, 0.651));
  const swatch = mix(mix(body, metal, wheel), cabin, part.x.smoothstep(28, 62));
  const material = materials.shaded(swatch);
  material.userData.batchFeatures = 'surface:bodywork';
  return material;
}
