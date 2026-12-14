import { cameraPosition, color, float, positionWorld, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { palette } from '../../../data/palette';
import { footprint } from '../../../render/LightField';
import { noise } from '../../../render/SurfaceDetail';
import { reel } from '../../../render/district/bayTrim';
import { Sculpt } from '../../../render/props/Sculpt';
import { l2Station } from '../data';

const doorX = 1.65;
const lintelY = 3.78;
const sillY = 0.534;
const postZ = [-3.02, 0.81, 4.65];
const lampZ = [-1.12, 2.73];
const lampY = 3.24;
const lampX = 1.38;
const { navy, brass, silver, schoolBusYellow, picketWhite, redDark, vestTrim, windowGlow } = palette;

export const bayLights = lampZ.map(dz =>
  footprint({
    type: 'point',
    color: 'light_window_warm',
    intensity: 9.5,
    range: 6.4,
    flicker: 'none',
    position: [l2Station.x + lampX, lampY, l2Station.z + dz],
    direction: [0, -1, 0],
  }),
);

/** Inside the door, an overhead pair of warm lamps lights the service
 * lane even in the roof shadow. Same centres as the pool on the apron. */
export function baySpill() {
  const local = positionWorld.xz.sub(vec2(l2Station.x, l2Station.z));
  const door = local.x.sub(0.39);
  const reach = door.mul(door).mul(0.32);
  let light: Node<'vec3'> = vec3(0);
  for (const z of lampZ) {
    const side = local.y.sub(z);
    const falloff = side.mul(side).mul(0.58).add(reach).add(1);
    light = light.add(color(windowGlow).mul(0.63).div(falloff));
  }
  return { glow: light };
}

/** Bays were measured from the inside of the piers. The hoses mount to
 * the slatted turnout rack across the service lane, clear of the sill. */
export function turnoutRack(low: boolean) {
  const rack = new Sculpt(low ? 6 : 8);
  const halfWidth = 1.19;
  const railY = 2.41;
  rack.box(navy, [0, 1.473, -0.092], [halfWidth * 2, 1.878, 0.18]);
  for (const side of [-1, 1]) {
    const x = halfWidth * side;
    rack.box(silver, [x, 1.52, -0.079], [0.094, 1.97, 0.15]);
    rack.box(redDark, [x, 1.52, 0.02], [0.058, 1.95, 0.06]);
    for (const h of [0.689, 0.824]) rack.box(schoolBusYellow, [x, h, 0.052], [0.091, 0.067, 0.024]);
    reel(rack, side * 0.565, 1.63, 0.459, side < 0 ? palette.survivorRed : palette.corgiOrange);
  }
  for (const h of [sillY + 0.12, railY]) {
    rack.box(redDark, [0, h, 0], [2.5, 0.13, 0.245], 0.014);
    rack.box(brass, [0, h + 0.063, 0.125], [2.44, 0.033, 0.032]);
  }
  // The return shelf over the two hose reels carries spare helmets.
  const shelfY = railY + 0.1;
  rack.box(navy, [0, railY, 0.18], [halfWidth * 2, 0.12, 0.46], 0.022);
  for (const x of [-0.86, -0.29, 0.29, 0.86]) {
    const shell = x < 0 ? palette.survivorRed : schoolBusYellow;
    const z = 0.19;
    rack.egg(vestTrim, [x, shelfY, z], [0.255, 0.049, 0.24]);
    rack.egg(shell, [x, shelfY + 0.036, z], [0.248, 0.038, 0.245]);
    rack.egg(shell, [x, shelfY + 0.07, z], [0.191, 0.171, 0.183]);
    rack.box(brass, [x, shelfY + 0.132, z + 0.171], [0.103, 0.129, 0.041], 0.016);
    if (!low) rack.box(navy, [x, shelfY + 0.132, z + 0.197], [0.067, 0.081, 0.014]);
  }
  // Connect the lower supply pipe to the sill behind the two reels.
  const pipeY = sillY + 0.37;
  rack.rod(brass, [-halfWidth, pipeY, 0.106], [halfWidth, pipeY, 0.106], 0.047);
  for (const x of [-0.78, 0, 0.78]) {
    rack.rod(redDark, [x, pipeY, 0.106], [x, sillY, 0.106], 0.072);
    rack.rod(silver, [x, pipeY, 0.012], [x, pipeY, 0.217], 0.093);
    rack.rod(navy, [x, pipeY, 0.215], [x, pipeY, 0.225], 0.059);
  }
  if (!low) for (let j = 0; j < 12; j++) rack.box(palette.navySeam, [0, 0.822 + j * 0.13, 0.003], [2.27, 0.044, 0.021]);
  return rack;
}

/** Wash water reflects the two lamps in broken vertical strips. Intersect
 * the reflected eye ray with their height without another scene render. */
export function washWater() {
  const bed = positionWorld.xz;
  const ripple = noise(bed.mul(vec2(17, 26))).sub(0.5);
  const pool = noise(bed.mul(vec2(0.68, 0.94)))
    .add(ripple.mul(0.18))
    .smoothstep(0.32, 0.49);
  const eye = cameraPosition.sub(positionWorld);
  const reflected = bed.sub(eye.xz.mul(float(lampY).sub(positionWorld.y).div(eye.y.max(0.1))));
  const film = pool.mul(0.82).add(0.18);
  let shine: Node<'vec3'> = vec3(0);
  for (const z of lampZ) {
    const delta = reflected.sub(vec2(l2Station.x + lampX, l2Station.z + z));
    const across = delta.x.sub(delta.y).add(ripple.mul(0.48));
    const along = delta.x.add(delta.y);
    const spread = across
      .mul(across)
      .mul(2.1 ** 2)
      .add(along.mul(along).mul(0.19 ** 2))
      .add(1);
    shine = shine.add(color(windowGlow).mul(1.48).div(spread));
  }
  const sky = color(palette.denimLight).mul(ripple.add(0.58).mul(0.52));
  return { tint: vec3(1).sub(film.mul(vec3(0.82, 0.76, 0.62))), glow: shine.add(sky).mul(film) };
}

/** Roller tracks, stone bands and hose guides attached to the existing portal. */
export function bayHardware(s: Sculpt, low: boolean) {
  const pierWidth = 0.36;
  for (const z of postZ) {
    s.box(vestTrim, [doorX, 2.14, z], [0.24, 3.24, pierWidth]);
    for (const face of [-1, 1]) {
      const railZ = z + face * 0.19;
      s.box(brass, [doorX + 0.11, 2.1, railZ], [0.074, 3.1, 0.045]);
      s.box(navy, [doorX - 0.04, 2.13, railZ], [0.21, 3.19, 0.065]);
    }
    for (const y of [sillY + 0.12, 3.39, 3.62]) {
      s.box(picketWhite, [doorX + 0.07, y, z], [0.28, 0.17, pierWidth + 0.14], 0.024);
    }
    if (!low)
      for (let course = 0; course < 12; course++) {
        s.box(course % 3 === 0 ? redDark : palette.brick, [doorX + 0.127, 0.93 + 0.2 * course, z], [0.053, 0.181, 0.34], 0.009);
      }
  }
  for (const z of lampZ) {
    s.box(navy, [doorX, lintelY, z], [0.31, 0.22, 3.54]);
    s.box(schoolBusYellow, [doorX + 0.16, lintelY - 0.085, z], [0.04, 0.04, 3.52]);
    for (let i = 0; i < 4; i++) {
      const y = lintelY - 0.22 + i * 0.093;
      s.box(i % 2 ? silver : picketWhite, [doorX - 0.27, y, z], [0.063, 0.082, 3.36]);
    }
    for (const side of [-1, 1]) {
      const edge = z + side * 1.52;
      s.box(brass, [-1.02, sillY + 0.02, edge], [4.98, 0.038, 0.056]);
      s.box(redDark, [-1.02, sillY + 0.015, edge + side * 0.08], [4.98, 0.026, 0.094]);
    }
  }
}
