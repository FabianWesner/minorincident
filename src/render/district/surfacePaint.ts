import { paletteTokens } from '../../data/palette';
import type { Node } from 'three/webgpu';
import { attribute, cameraPosition, float, mix, normalWorld, positionGeometry, positionWorld, varying, vec2, vec3 } from 'three/tsl';
import { noise } from '../SurfaceDetail';
import { stubble } from './grassDetail';

/** Cut stone with pale chips on the sunward lip of each joint. */
export function paving(base: Node<'vec3'>, road: boolean) {
  const p = positionWorld.xz;
  const grit = noise(p.mul(42)).sub(0.5);
  const chalk = noise(p.mul(5.5)).sub(0.5);
  const stain = noise(p.mul(0.94)).sub(0.5);
  const grain = grit.mul(0.31).add(chalk.mul(0.145)).add(stain.mul(0.18));
  if (road) {
    const flecks = grit.smoothstep(0.28, 0.5).mul(0.058);
    const slurry = noise(p.mul(0.32)).smoothstep(0.38, 0.73);
    return base
      .mul(grain.add(0.92))
      .mul(mix(vec3(0.87, 0.97, 1.08), vec3(1.05, 0.97, 0.88), slurry))
      .add(flecks);
  }
  const tile = p.mul(2).add(chalk.mul(0.021));
  const local = tile.fract().sub(0.5);
  const block = noise(tile.floor().mul(7)).sub(0.5);
  const d = local.abs();
  const bevel = d.x.max(d.y).add(d.x.min(d.y).smoothstep(0.41, 0.5).mul(0.02));
  const seam = bevel.smoothstep(0.462, 0.503);
  const lip = bevel
    .smoothstep(0.415, 0.475)
    .mul(local.dot(vec2(1, -1)))
    .mul(0.56);
  const moss = noise(p.mul(2.4)).smoothstep(0.66, 0.84);
  const tileTint = mix(vec3(1, 0.89, 0.8), vec3(0.83, 0.96, 1.12), block.add(0.5));
  return base.mul(tileTint).mul(
    float(1)
      .add(grain.mul(0.68))
      .add(block.mul(0.25))
      .add(lip)
      .sub(seam.mul(moss.mul(0.38).add(0.46))),
  );
}

/** Layered lawn clumps and the silvery reverse of alternate mower passes. */
export function lawn(base: Node<'vec3'>) {
  const p = positionWorld.xz;
  const shoots = noise(p.mul(vec2(32, 18))).sub(0.5);
  const clumps = noise(p.mul(4.4)).add(shoots.mul(0.55)).smoothstep(0.34, 0.74);
  const dry = noise(p.mul(0.75)).add(clumps.mul(0.3)).smoothstep(0.67, 1);
  const sweep = p.dot(vec2(1.95, 1.25)).add(shoots.mul(0.4)).sin().smoothstep(-0.28, 0.28);
  return base
    .mul(mix(vec3(0.66, 0.85, 0.77), vec3(1.31, 1.06, 0.65), dry))
    .mul(clumps.mul(0.187).add(shoots.mul(0.18)).add(sweep.mul(0.12)).add(0.831))
    .mul(stubble());
}

// A continuous course across adjoining faces, even as the instanced district
// switches from near to distant geometry. Leave flat decks and fascias alone.
export function roofTiles(swatch: Node<'vec3'>) {
  const base = varying(swatch);
  const pitch = normalWorld.y;
  const mask = pitch.smoothstep(0.52, 0.71).mul(pitch.smoothstep(0.957, 0.992).oneMinus()).mul(positionWorld.y.smoothstep(2.06, 2.45));
  const along = normalWorld.x.abs().greaterThan(normalWorld.z.abs()).select(positionWorld.z, positionWorld.x);
  const course = positionWorld.y.mul(5.85);
  const p = vec2(along.mul(2.23).add(course.floor().mul(0.5)), course);
  const tile = noise(p.floor().mul(3.21));
  const local = p.fract();
  const cut = local.x.sub(0.5).abs().smoothstep(0.444, 0.499).mul(local.y.smoothstep(0.5, 0.98).oneMinus());
  const seam = local.y.smoothstep(0.76, 1).max(cut);
  const lip = local.y.smoothstep(0, 0.159).oneMinus();
  const face = base.mul(tile.mul(0.44).add(0.86)).add(vec3(0.031, 0.042, 0.073).mul(tile.add(0.8)));
  const finish = mix(base, face.mul(seam.mul(-0.49).add(lip.mul(0.28)).add(1)), mask);
  // Unlit glass is baked into the same dark enamel swatch as the
  // window reveals. Reflect the street on upright faces only, including
  // non-powered attic panes, without changing their lamp state.
  const enamel = attribute('_palette', 'float').sub(paletteTokens.indexOf('uiDark')).abs().lessThan(0.5);
  return enamel.select(finish.add(reflectedSky(along)), finish);
}

function reflectedSky(along: Node<'float'>) {
  const polish = normalWorld.y.abs().smoothstep(0.025, 0.18).oneMinus().mul(positionGeometry.y.smoothstep(0.82, 1.418));
  const view = cameraPosition.sub(positionWorld).normalize();
  const broad = along
    .mul(0.759)
    .add(view.dot(vec3(0.649, 0.23, -0.83)))
    .add(positionWorld.y.mul(1.471))
    .sin();
  const glint = broad.smoothstep(0.869, 0.939).mul(0.24);
  const sky = mix(vec3(0.087, 0.104, 0.186), vec3(0.169, 0.356, 0.436), broad.mul(0.496).add(0.5));
  return sky.add(glint).mul(polish);
}

// A translucent-looking safety band follows the actual animated door leaves.
// LODs quantize the glass to different swatches. The panes share a 3.5 cm
// rebate in the hinge frame. Geometry-space coordinates follow both leaves.
export function entryGlass(base: Node<'vec3'>) {
  const height = positionWorld.y;
  const glass = mix(vec3(0.015, 0.119, 0.167), vec3(0.228, 0.626, 0.727), height.smoothstep(0.73, 2.89));
  const d = height.sub(1.465).abs();
  const frost = d.smoothstep(0.117, 0.127).oneMinus().max(d.sub(0.153).abs().smoothstep(0.006, 0.017).oneMinus());
  const streak = positionWorld.x.add(positionWorld.z).sub(height.mul(0.47)).mul(1.77).fract();
  const light = streak.sub(0.52).abs().smoothstep(0.131, 0.15).oneMinus().mul(0.092);
  const pane = positionGeometry.x
    .sub(0.034)
    .abs()
    .lessThan(0.022)
    .and(positionGeometry.y.greaterThan(0.115))
    .and(positionGeometry.y.lessThan(2.212));
  return pane.select(mix(glass.add(light), vec3(0.59, 0.914, 0.85), frost), varying(base));
}

/** Staggered courses, lime joints, top-edge catches and splashback at grade.
 * The two street elevations share one UV-free pattern across the LODs. */
export function runningBond(base: Node<'vec3'>) {
  const height = positionWorld.y;
  const along = normalWorld.x.abs().greaterThan(normalWorld.z.abs()).select(positionWorld.z, positionWorld.x);
  const metres = vec2(along, height);
  const course = height.div(0.185);
  const p = vec2(along.div(0.395).add(course.floor().mul(0.5)), course);
  const local = p.fract();
  const edge = local.min(local.oneMinus()).mul(vec2(2, 1));
  const rough = noise(metres.mul(36)).sub(0.5);
  const joint = edge.x.min(edge.y).add(rough.mul(0.031)).smoothstep(0.006, 0.079);
  const light = local.y.smoothstep(0.78, 0.97).mul(0.218);
  const kiln = noise(p.floor().mul(7.5)).sub(0.5);
  const tint = vec3(1, 0.917, 0.868).add(vec3(0.39, 0.61, 0.72).mul(kiln));
  const shade = height.smoothstep(0.12, 1.36).mul(0.36).add(0.64);
  const block = base.mul(tint).mul(light.add(1)).add(rough.mul(0.037));
  return mix(base.mul(0.53).add(vec3(0.121, 0.095, 0.073)), block, joint).mul(shade);
}

/** Mineral aggregate on the dark membrane and capped seams between rolls.
 * Limit the finish to wall/roof palette indices, leaving the cutaway interiors alone. */
export function shopFinish(swatch: Node<'vec3'>) {
  const base = varying(swatch);
  const token = attribute('_palette', 'float');
  const painted = token
    .sub(paletteTokens.indexOf('canvasTan'))
    .abs()
    .lessThan(0.5)
    .or(token.sub(paletteTokens.indexOf('picketWhite')).abs().lessThan(0.5))
    .or(token.sub(paletteTokens.indexOf('sidewalk')).abs().lessThan(0.5));
  const elevation = positionGeometry.y;
  const masonry = token.sub(paletteTokens.indexOf('brick')).abs().lessThan(0.5);
  const wall = masonry.or(painted.and(elevation.greaterThan(0.16)).and(elevation.lessThan(3.21))).and(normalWorld.y.abs().lessThan(0.1));
  const footing = elevation.smoothstep(0.57, 0.59).mul(0.39).add(0.61);
  const ledge = elevation.sub(0.629).abs().smoothstep(0.032, 0.049).oneMinus().mul(0.19);
  const brick = runningBond(base).mul(footing).add(ledge);
  const deck = normalWorld.y
    .greaterThan(0.96)
    .and(positionGeometry.y.greaterThan(3))
    .and(token.sub(paletteTokens.indexOf('asphalt')).abs().lessThan(0.5).or(masonry));
  const p = positionGeometry.xz;
  const strip = p.x.div(0.89);
  const lap = strip.fract().smoothstep(0.94, 0.99);
  const seam = strip.fract().smoothstep(0.012, 0.065);
  const variation = noise(vec2(strip.floor(), p.y.mul(0.37)))
    .mul(0.27)
    .add(0.89);
  const grit = noise(p.mul(42)).mul(0.21);
  const crossJoint = p.y.div(2.4).add(strip.floor().mul(0.5)).fract().smoothstep(0.008, 0.033);
  const tar = base.mul(variation.add(grit).add(lap.mul(0.59)).mul(seam.mul(0.56).add(0.44)).mul(crossJoint.mul(0.38).add(0.62)));
  const pane = token.sub(paletteTokens.indexOf('backpackTeal')).abs().lessThan(0.5);
  const along = normalWorld.x.abs().greaterThan(normalWorld.z.abs()).select(positionWorld.z, positionWorld.x);
  const reflected = base.mul(0.62).add(reflectedSky(along));
  return deck.select(tar, wall.select(brick, pane.select(reflected, base)));
}
