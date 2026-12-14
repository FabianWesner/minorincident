import type { Object3D } from 'three';
import { fingers } from '../handJoints';
import type { Greeting } from './briefingPose';
import { ease, pulse } from './pose';

// A full curl wraps the fingertips back up toward the base of the
// thumb. The relaxed hand leaves more daylight between the fingertips.
function hand(root: Object3D, side: 'L' | 'R') {
  const sign = side === 'R' ? 1 : -1;
  const thumb = root.getObjectByName('thumb' + side)!;
  const pads = fingers.map(([digit]) => ({
    base: root.getObjectByName(digit + side)!,
    tip: root.getObjectByName(digit + 'Tip' + side)!,
  }));
  let curl = 0.21, spread = 0;
  return (goal: number, fan: number, dt: number, fast: boolean) => {
    const follow = 1 - Math.exp(-(fast ? 74 : 23) * dt);
    curl += (goal - curl) * follow;
    spread += (fan - spread) * follow;
    thumb.rotation.set(sign * (0.25 * curl - 0.36 * spread), sign * (1.11 * curl - 0.39 * spread), 0.23 * spread, 'YXZ');
    for (let i = 0; i < pads.length; i++) {
      const arc = curl + (0.06 * (i - 1) - 0.046) * (1 - spread) * (1 - curl);
      const { base, tip } = pads[i];
      base.rotation.set(sign * (arc * 1.21 - 0.062 * spread), 0, (1 - i) * (0.036 + 0.238 * spread));
      tip.rotation.x = sign * arc * 1.57;
    }
  };
}

export class Grasp {
  private readonly socket: Object3D;
  private readonly left;
  private readonly right;
  constructor(root: Object3D) {
    this.socket = root.getObjectByName('weaponSocketR')!;
    this.left = hand(root, 'L');
    this.right = hand(root, 'R');
  }
  get occupied() {
    return this.socket.children.some(node => node.visible);
  }
  pose(name: string, t: number, dt: number, attacking: boolean, carrying: boolean, greeting?: Greeting) {
    const active = name === 'run' || name === 'start';
    let curl = active ? 0.53 : name === 'walk' ? 0.32 : 0.22;
    let fan = 0;
    if (attacking) {
      curl = 0.93;
      if (name.startsWith('unarmed-')) curl = 0.63 + 0.37 * ease(0, 0.12, t) * ease(1, 0.44, t);
      if (name.startsWith('throw')) {
        fan = pulse(0.13, 0.29, 0.83, t);
        curl = 0.9 - 0.86 * fan;
      }
    } else if (name === 'ride') curl = 0.88;
    else if (name === 'mount' || name === 'dismount') curl = 0.24 + 0.64 * ease(0.29, 0.72, name === 'mount' ? t : 1 - t);
    else if (name === 'shield' || name === 'hurt' || name === 'get-up' || name === 'knockdown') {
      fan = 0.62;
      curl = 0.073;
    } else if (name === 'die') {
      fan = pulse(0.04, 0.26, 0.58, t);
      curl = 0.39 - 0.33 * fan;
    } else if (carrying || name === 'hand-over' || name === 'receive') {
      curl = 0.27;
      fan = 0.42;
    } else if (name === 'rack-grab') curl = 0.83 * ease(0.34, 0.58, t);
    this.left(curl, fan, dt, attacking);
    const wave = greeting?.wave ?? 0;
    // Keep an equipped prop seated between actions. The release pose
    // of a throw and the original attachment transform take precedence.
    const holding = !attacking && !carrying && !greeting && this.occupied;
    this.right(holding ? 0.92 : curl * (1 - wave), holding ? 0 : Math.max(wave, fan), dt, attacking || holding);
  }
}
