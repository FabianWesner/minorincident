import type { Node } from 'three/webgpu';
import { cos, positionGeometry, sin, vec3 } from 'three/tsl';

// A narrow pointed blade and a shorter heart-shaped bract. Both fans
// share the same vertex count so LOW always breaks at a whole outline.
const blade = [
  [-1, 0, 0],
  [-0.52, 0.235, 0.099],
  [-0.232, 0.465, 0.221],
  [0.156, 0.358, 0.206],
  [0.521, 0.364, 0.233],
  [1, 0, 0.197],
  [0.508, -0.309, 0.253],
  [0.196, -0.368, 0.176],
  [-0.177, -0.412, 0.257],
  [-0.542, -0.208, 0.145],
];
const flower = [
  [-0.898, 0, -0.102],
  [-0.289, 0.246, 0.18],
  [0.179, 0.493, 0.277],
  [0.511, 0.415, 0.281],
  [0.681, 0.221, 0.335],
  [0.573, 0.031, 0.239],
  [0.714, -0.204, 0.286],
  [0.503, -0.423, 0.256],
  [0.114, -0.483, 0.241],
  [-0.273, -0.261, 0.169],
];

export function airborne(radius: number, petal: boolean) {
  const rim = petal ? flower : blade;
  const vertices: number[] = [];
  for (const [i, p] of rim.entries()) vertices.push(0, 0, 0, ...p, ...rim[(i + 1) % rim.length]);
  return vertices.map(v => v * radius);
}

export function tumble(t: Node<'float'>, seed: Node<'vec3'>) {
  const phase = t.mul(seed.y.mul(0.178).add(1.547)).add(seed.z);
  const tilt = sin(phase.mul(1.35).add(seed.x)).mul(1.083);
  const spin = phase.mul(0.756).add(seed.x);
  const turn = phase.add(tilt);
  const { x, y, z } = positionGeometry;
  const v = y.mul(cos(tilt)).sub(z.mul(sin(tilt)));
  const w = y.mul(sin(tilt)).add(z.mul(cos(tilt)));
  const u = x.mul(cos(turn)).sub(v.mul(sin(turn)));
  const height = x.mul(sin(turn)).add(v.mul(cos(turn)));
  const drift = vec3(sin(spin).mul(0.123), sin(phase).mul(0.061), cos(spin).mul(0.217));
  return vec3(u.mul(cos(spin)).sub(w.mul(sin(spin))), height, u.mul(sin(spin)).add(w.mul(cos(spin)))).add(drift);
}
