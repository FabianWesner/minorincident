import { NearestFilter, Vector2, type Camera, type Node, type TextureNode } from 'three/webgpu';
import {
  cameraPosition,
  float,
  getViewPosition,
  max,
  mix,
  normalWorld,
  positionWorld,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  screenCoordinate,
  texture,
  textureSize,
  rtt,
} from 'three/tsl';
import type { Lighting } from '../Lighting';

/** Wrap the key around curved forms. Sky and pavement fill the unlit side independently
 * of the shadow map so shapes still have volume under an awning. */
export function canopyLight(
  lighting: Lighting,
  surface: Node<'vec3'>,
  visibility: Node<'float'>,
  figure: Node<'float'>,
  shine: Node<'float'>,
  edgeColour: Node<'vec3'>,
) {
  const view = cameraPosition.sub(positionWorld).normalize();
  const up = normalWorld.y.mul(0.5).add(0.5);
  const half = view.add(lighting.direction).normalize();
  const sun = lighting.direction.dot(normalWorld).mul(0.8).add(0.2).max(0);
  const hemi = mix(lighting.groundAmbient, lighting.skyAmbient, up);
  const sky = hemi.mul(up.mul(0.44).add(0.38)).mul(lighting.shadow);
  const bounce = vec3(0.24, 0.115, 0.07).mul(up.oneMinus());
  const shadowPoint = positionWorld.xz.sub(lighting.direction.xz.mul(positionWorld.y.div(lighting.direction.y.max(0.1))));
  const wind = shadowPoint.mul(0.91).add(lighting.clock.mul(1.33)).sin().mul(0.054);
  const leaves = texture(lighting.leaves, shadowPoint.add(wind).mul(1 / 22)).r;
  const key = visibility.mul(leaves.mul(lighting.canopyShade).mul(figure.mul(-0.5).add(1)).oneMinus());
  const diffuse = lighting.color.mul(lighting.intensity).mul(sun).mul(key);
  const rim = normalWorld.dot(view).saturate().oneMinus().pow(3.2);
  const glint = normalWorld.dot(half).max(0).pow(28).mul(key).mul(0.1);
  // Keep the seams between adjacent cream panels. Dark cloth and faces need
  // the sky fill, but bright hats and white fur carry their own contrast.
  const chalk = surface.dot(vec3(0.24, 0.62, 0.14)).smoothstep(0.44, 0.91);
  const fill = figure.mul(0.32).mul(chalk.mul(0.82).oneMinus());
  const light = sky.add(bounce).add(diffuse).mul(chalk.mul(figure).mul(0.42).oneMinus()).add(fill);
  const edge = rim.mul(sun.mul(0.38).add(0.045)).mul(figure.mul(0.68).add(1));
  return surface.mul(light).add(edgeColour.mul(glint.add(edge).mul(shine)));
}

/** Keep the miniature falloff on foreground and background streets, without
 * smearing a nearby face or shop fascia just because it is high in the frame.
 * The optical axis intersects the walking plane at roughly chest height.
 * Measure the height of that axis at the pixel's depth. This also follows
 * the lower camera angle during a delivery and the wider lens on the bike. */
export function streetFocus(depth: TextureNode, camera: Camera) {
  const point = getViewPosition(uv(), depth.r, uniform(camera.projectionMatrixInverse));
  const height = uniform(camera.matrixWorld).mul(vec4(0, 0, point.z, 1)).y;
  return height.sub(0.75).abs().smoothstep(1.15, 3.2);
}

/** Paired depth neighbourhoods. Opposite slopes cancel on a flat street, while
 * creases and ground contacts pick up a soft, plum-coloured occlusion shadow.
 * Work in view metres, so the kernel follows camera zoom on either backend.
 *
 * The kernel is turned from pixel to pixel in a block of 4 x 4, at half size, and
 * `resolve` averages exactly one block: every direction counts once wherever the
 * window lies, so nothing of the pattern is left. Shown unaveraged it was a fine
 * weave fixed to the screen, wider with every step of the zoom, and skin that
 * breathes under it crawled. */
export function contactLight(depth: TextureNode, camera: Camera, pairs: number) {
  const inverse = uniform(camera.projectionMatrixInverse);
  const world = uniform(camera.matrixWorld);
  const centre = getViewPosition(uv(), depth.r, inverse);
  // The middle of a cell of half size is a corner between four pixels. Stand on one of them, or the two
  // ends of a pair lie unevenly round it, and all that is far away or seen flat turns dark in stripes.
  const pixels = uniform(new Vector2()).onRenderUpdate(({ renderer }, { value }) => void renderer!.getDrawingBufferSize(value));
  const pixel = uv().mul(pixels).sub(0.5).floor().add(0.5).div(pixels);
  const there = getViewPosition(pixel, depth.sample(pixel).r, inverse);
  // Half floats: metres are counted from about where the lens meets the street.
  const from = world.mul(vec4(0, 0, 0, 1)).y.max(0).div(world.mul(vec4(0, 0, 1, 0)).y.max(0.25));
  const cell = screenCoordinate.floor().mod(4);
  const phase = cell.x.mul(4).add(cell.y.mul(5)).mod(16).add(0.5).mul(Math.PI / 16);
  const raw = rtt(vec4(occlusion(depth, inverse, pixel, there, phase, pairs), there.z.add(from), 0, 1), null, null, {
    resolutionScale: 0.5,
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  const size = vec2(textureSize(raw) as unknown as Node<'uvec2'>);
  const at = uv().mul(size);
  const texel = (x: Node<'vec2'>) => raw.sample(x.add(0.5).div(size)).xy;
  const own = at.floor();
  const middle = texel(own);
  // Follow the surface, not the depth: of both neighbours the nearer one lies on it.
  const slope = (step: Node<'vec2'>) => {
    const ahead = texel(own.add(step)).y.sub(middle.y),
      back = middle.y.sub(texel(own.sub(step)).y);
    return ahead.abs().lessThan(back.abs()).select(ahead, back);
  };
  const lean = vec2(slope(vec2(1, 0)), slope(vec2(0, 1)));
  const first = at.sub(1.5).floor();
  // As far as half floats and the depth itself can tell.
  const near = centre.z.mul(-0.004).max(0.04);
  let sum: Node<'float'> = float(0),
    weight: Node<'float'> = float(0);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const spot = first.add(vec2(x, y));
      const cell = texel(spot);
      const off = cell.y.sub(centre.z.add(from)).sub(lean.dot(spot.add(0.25).sub(at)));
      // At an edge where no neighbour lies on this surface, the closest one speaks.
      const same = off.abs().smoothstep(near, near.mul(3)).oneMinus().add(float(0.00001).div(off.mul(off).add(0.001)));
      sum = sum.add(cell.x.mul(same));
      weight = weight.add(same);
    }
  return { raw, light: vec3(1).sub(vec3(0.84, 0.94, 0.82).mul(sum.div(weight))) };
}

function occlusion(depth: TextureNode, inverse: Node<'mat4'>, at: Node<'vec2'>, centre: Node<'vec3'>, phase: Node<'float'>, pairs: number) {
  const x = vec2(phase.cos(), phase.sin());
  const y = vec2(x.y.negate(), x.x);
  const screen = inverse.mul(vec4(1, 1, 0, 0)).xy.mul(centre.z.negate().mul(2));
  let sum: Node<'float'> = float(0);
  for (let i = 0; i < pairs; i++) {
    const angle = 2.4 * i;
    const distance = 0.022 + 0.32 * ((i + 0.5) / pairs) ** 2;
    const delta = x
      .mul(Math.cos(angle))
      .add(y.mul(Math.sin(angle)))
      .mul(distance)
      .div(screen);
    const slope = (point: Node<'vec2'>) => {
      const dz = getViewPosition(point, depth.sample(point).r, inverse).z.sub(centre.z);
      return dz
        .div(
          dz
            .mul(dz)
            .add(distance * distance)
            .sqrt(),
        )
        .mul(dz.abs().smoothstep(0.24, 0.83).oneMinus());
    };
    sum = sum.add(
      max(
        0,
        slope(at.add(delta))
          .add(slope(at.sub(delta)))
          .sub(0.05),
      ),
    );
  }
  return sum.div(pairs).mul(1.05).min(0.72);
}
