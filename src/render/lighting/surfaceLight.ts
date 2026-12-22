import type { Camera, Node, TextureNode } from 'three/webgpu';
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
 * Work in view metres, so the kernel follows camera zoom on either backend. */
export function contactLight(depth: TextureNode, camera: Camera, pairs: number) {
  const inverse = uniform(camera.projectionMatrixInverse);
  const centre = getViewPosition(uv(), depth.r, inverse);
  const phase = screenCoordinate.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.982).fract().mul(3.14159);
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
        slope(uv().add(delta))
          .add(slope(uv().sub(delta)))
          .sub(0.05),
      ),
    );
  }
  return vec3(1).sub(vec3(0.84, 0.94, 0.82).mul(sum.div(pairs).mul(1.05).min(0.72)));
}
