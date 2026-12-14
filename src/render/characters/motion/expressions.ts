import { type Object3D } from 'three';
import { ease, pulse, tau } from './pose';

// Brows turn together in concentration and part in surprise. A separate
// mouth interior replaces the curved smile as the jaw opens. All distances
// are in the same bind space as the courier's eyelids and eye sockets.
type Expression = [brow: number, lift: number, worry: number, open: number, width: number, lids: number];

function emotion(name: string, t: number, striking: boolean, aiming: boolean, second: number): Expression {
  const effort = pulse(0, 0.197, 0.85, t);
  const breath = 0.5 - 0.5 * Math.cos(second * tau * 1.16);
  if (name === 'die' || name === 'knockdown') {
    const shock = pulse(0, 0.12, 0.49, t);
    return [0.69, -0.12, 0.88, 0.17 + shock * 0.79, 0.73, 1 - 0.92 * ease(0.06, 0.23, t)];
  }
  if (name === 'hurt') {
    const recoil = pulse(0, 0.2, 0.86, t);
    return [0.53, -0.39, 0.94, recoil * 0.92, 0.96, 0.89 - recoil * 0.78];
  }
  if (name === 'shield') {
    const hide = pulse(0, 0.22, 0.89, t);
    return [0.9, 0.23, 0.92, 0.72 + 0.24 * hide, 0.68, 1.09 - 1.01 * hide];
  }
  if (name.startsWith('get-up') || name === 'crawl') {
    const rise = name === 'crawl' ? 0.65 : ease(0.04, 0.79, t);
    return [0.85 - rise * 1.7, -0.1, 0.96, 0.25 + 0.46 * breath, 0.77, 0.18 + rise * 0.71];
  }
  if (aiming || name.startsWith('shoot')) {
    return [-1, -0.29, 0.86, 0.32 * effort, 0.91, 0.83 - 0.29 * effort];
  }
  if (striking) return [-1, -0.17, 0.95, 0.09 + 0.83 * effort, 1, 0.94 - 0.32 * effort];
  if (name === 'hand-over' || name === 'receive' || name === 'interact') {
    const nod = pulse(0.05, 0.37, 0.74, t);
    return [0.19, 0.76 * nod, -0.19 * nod, 0, 1, 1 - 0.14 * nod];
  }
  if (name === 'run' || name === 'start' || name === 'ride') return [-0.38, 0.08, 0.38, 0.36 + 0.16 * breath, 0.6, 0.96];
  return [0.14 * Math.sin(second * 1.68), 0.18 * breath, 0, 0, 1, 1];
}

/** Driven by the same sampled phase as the gesture, including moving
 * overlays and scripted flinches. Repeated presentation frames hold still. */
export class CourierExpression {
  private readonly sides;
  private readonly mouth: Object3D;
  private readonly rest: number;
  private current?: Expression;
  constructor(root: Object3D) {
    this.mouth = root.getObjectByName('mouth')!;
    this.rest = this.mouth.position.x;
    this.sides = ['L', 'R'].map((side, i) => {
      const brow = root.getObjectByName('brow' + side)!;
      return { k: i ? 1 : -1, brow, y: brow.position.y, smile: root.getObjectByName('smile' + side)! };
    });
  }
  apply(name: string, phase: number, time: number, dt: number, striking = false, aiming = false): number {
    const target = emotion(name, phase, striking, aiming, time);
    const current = (this.current ??= target);
    const gain = dt < 0 || dt > 0.25 ? 1 : 1 - Math.exp(-dt * (striking || name === 'hurt' ? 46 : 24));
    for (let i = 0; i < current.length; i++) current[i] += (target[i] - current[i]) * gain;
    const [tilt, lift, worry, open, width, lids] = current;
    const reveal = ease(0.07, 0.37, open);
    this.mouth.position.x = this.rest + 0.037 * ease(0.06, 0.226, open);
    this.mouth.scale.set(width * reveal + 0.001, Math.max(0.001, open), width * reveal + 0.001);
    for (const { k, brow, y, smile } of this.sides) {
      brow.position.y = y + lift * 0.014 + k * 0.003 * Math.sin(2.2 * time) * lids;
      brow.rotation.x = k * tilt * 0.39;
      smile.rotation.set(k * worry * 0.56, -k * worry * 0.14, 0, 'YXZ');
      smile.scale.setScalar(Math.max(0.001, 1 - reveal));
    }
    return lids;
  }
}
