import type { Materials } from '../../../render/Materials';
import { paletteTokens } from '../../../data/palette';
import { float, mix, positionWorld, uniform, vec3 } from 'three/tsl';
import { paving } from '../../../render/district/surfacePaint';
import { noise, surfaceDetail } from '../../../render/SurfaceDetail';

function streetDistance() {
  const p = positionWorld.xz;
  const across = p.x.add(64).abs().min(p.x.add(30).abs()).min(p.x.sub(14).abs()).min(p.x.sub(50).abs());
  const along = p.y.abs().min(p.y.sub(30).abs()).min(p.y.add(31).abs());
  return across.min(along);
}

/** Runoff from the gardens. Dips pick up blue sky and broken amber
 * reflections from the sunlit houses. The middle of each lane stays dry. */
export function wateredRoad(materials: Materials) {
  const base = materials.sample(uniform(paletteTokens.indexOf('asphalt')));
  const road = paving(surfaceDetail('asphalt', base, materials.look.nodes), true);
  const p = positionWorld.xz;
  const centre = streetDistance();
  const gutter = centre.smoothstep(1.43, 2.52);
  const aggregate = noise(p.mul(33));
  const low = noise(p.mul(0.52))
    .add(noise(p.mul(3.2)).mul(0.215))
    .add(aggregate.mul(0.102));
  const pool = low.add(gutter.mul(0.77));
  const damp = pool.smoothstep(1.01, 1.34);
  const water = pool.smoothstep(1.391, 1.447);
  const lip = pool.sub(1.426).abs().smoothstep(0.001, 0.038).oneMinus();
  const sky = mix(vec3(0.117, 0.199, 0.315), vec3(0.47, 0.326, 0.236), noise(p.mul(1.97)));
  const tracks = centre.sub(1.316).abs().sub(0.657).abs();
  const wear = tracks.add(aggregate.mul(0.115)).smoothstep(0.09, 0.294).oneMinus();
  const dry = road.mul(float(1).sub(wear.mul(0.158)).sub(damp.mul(0.274)));
  const reflection = sky.mul(water.mul(0.38).add(lip.mul(aggregate).mul(0.55)));
  return materials.shaded(dry.add(reflection), undefined, { road: float(1) }).seeThrough();
}

/** The white stripe tops lie at 72 and 73 mm. The same baked primitive
 * contains the curb lips at 100 mm, which stay clear of tire wear. */
export function roadPaint(materials: Materials) {
  const white = materials.sample(uniform(paletteTokens.indexOf('picketWhite')));
  const p = positionWorld.xz;
  const chips = noise(p.mul(42));
  const footprint = noise(p.mul(7.514));
  const centre = streetDistance();
  const tracks = centre.sub(1.386).abs().smoothstep(0.116, 0.406).oneMinus();
  const bare = chips.add(footprint.mul(0.316)).add(tracks.mul(0.239)).smoothstep(0.982, 1.164);
  const tint = white.mul(chips.mul(0.24).add(0.862)).mul(tracks.mul(-0.133).add(1));
  const paint = mix(tint, vec3(0.157, 0.137, 0.171), bare);
  const stripe = positionWorld.y.sub(0.0725).abs().smoothstep(0.003, 0.009).oneMinus();
  return materials.shaded(mix(white, paint, stripe)).seeThrough();
}
