import { BufferGeometry, Color, Float32BufferAttribute, MeshBasicNodeMaterial, SphereGeometry, type Mesh, type Group } from 'three/webgpu';
import { attribute, positionGeometry, sin, uniform, vec3 } from 'three/tsl';

/** Small fire rooted to the bonnet, separate from the blast and world-space
 * smoke. One shared draw, with the tall tips shearing away from the core. */
export function tongues() {
  const p: number[] = [],
    colors: number[] = [],
    sway: number[] = [],
    indices: number[] = [];
  const sides = 8;
  const ramp = [
    new Color('#cd2708'),
    new Color('#ff6711').multiplyScalar(1.15),
    new Color('#ffd965').multiplyScalar(1.36),
    new Color('#ff600c'),
    new Color('#b32410'),
  ];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996,
      d = i ? 0.31 : 0,
      r = i ? 0.17 : 0.31,
      h = i ? 0.9 + Math.sin(a * 6) * 0.35 : 1.45;
    const start = p.length / 3;
    for (const [j, [t, width]] of [
      [0, 0.44],
      [0.25, 1],
      [0.56, 0.73],
      [0.78, 0.49],
      [1, 0.01],
    ].entries()) {
      for (let k = 0; k < sides; k++) {
        const angle = (k * 2 * Math.PI) / sides;
        p.push(
          Math.cos(a) * d + Math.cos(angle) * r * width - t * t * 0.19,
          h * t - 0.31,
          Math.sin(a) * d * 0.84 + Math.sin(angle) * r * width,
        );
        colors.push(...ramp[j].toArray());
        sway.push(t * t, a);
        if (!j) continue;
        const at = start + (j - 1) * sides,
          m = at + k,
          n = at + ((k + 1) % sides);
        indices.push(m, m + sides, n, n, m + sides, n + sides);
      }
    }
  }
  const g = new BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.setAttribute('flicker', new Float32BufferAttribute(sway, 2));
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 0.32;
  return g;
}

/** Rise independently, with zero scale and zero velocity of the scale at
 * the loop boundary. The original smoke visibility overrides still apply. */
export function waft(smoke: Group, tick: number, id: number) {
  for (const [i, puff] of smoke.children.entries()) {
    const phase = (tick / 105 + i / smoke.children.length + id * 0.375) % 1;
    const wind = phase * phase;
    const s = Math.sin(phase * Math.PI);
    const size = (0.9 + phase * 1.6) * Math.min(1, 2.1 * s * s);
    puff.position.set(-0.45 * wind + Math.sin(i * 9 + phase * 6) * 0.14, 0.86 + phase * 2.13, Math.cos(i * 13 + phase * 7) * 0.23);
    puff.scale.set(size, size * 1.1, size);
  }
}

export class WreckEffect {
  readonly puff = new SphereGeometry(0.3, 9, 7);
  readonly ash = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.39, vertexColors: true, depthWrite: false });
  readonly fire = tongues();
  readonly heat = new MeshBasicNodeMaterial({ vertexColors: true });
  readonly clock = uniform(0);
  constructor() {
    const pos = this.puff.getAttribute('position');
    const shade = [];
    for (let i = 0; i < pos.count; i++) {
      const c = new Color('#392835').lerp(new Color('#918491'), (pos.getY(i) + 0.3) / 0.6);
      shade.push(...c.toArray());
    }
    this.puff.setAttribute('color', new Float32BufferAttribute(shade, 3));
    const { x: amount, y: offset } = attribute('flicker', 'vec2');
    const t = this.clock.mul(0.214).add(offset);
    this.heat.positionNode = positionGeometry.add(
      vec3(sin(t).mul(0.13), sin(t.mul(1.7)).mul(0.21), sin(t.mul(0.76)).mul(0.095)).mul(amount),
    );
  }
  pose(smoke: Group, fire: Mesh, tick: number, id: number) {
    if (smoke.visible) waft(smoke, tick, id);
    if (fire.visible) this.clock.value = tick;
  }
  dispose() {
    this.puff.dispose();
    this.ash.dispose();
    this.fire.dispose();
    this.heat.dispose();
  }
}
