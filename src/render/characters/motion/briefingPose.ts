import { ease, pulse, type Movement } from './pose';
import { upperBody } from './strike';
import type { Object3D } from 'three';

/** The mission clock is stopped at the curb. Only these three figures
 * see this time. The outgoing pose yields to any control at Begin. */
export class Greeting {
  seconds = 0;
  release = 0;

  // Decay in simulation ticks after Begin so a replay step can skip
  // the entire dissolve and still resume the correct locomotion.
  leave(ticks: number) {
    this.release = 1 - ease(0, 13, ticks);
  }
  get exchange() {
    return this.seconds % 9;
  }
  get wave() {
    return ease(0.52, 1.05, this.exchange) * ease(2.12, 1.56, this.exchange) * this.release;
  }
  get look() {
    return ease(2.15, 2.77, this.exchange) * ease(4.09, 3.48, this.exchange) * this.release;
  }

  courier(root: Object3D) {
    const s = this.exchange;
    if (this.wave) upperBody(root, hello, s, this.wave);
    if (this.look) upperBody(root, checkDog, s, this.look);
  }

  corgi(root: Object3D) {
    const s = this.exchange;
    const notice = ease(2.48, 2.92, s) * ease(4.42, 3.75, s) * this.release;
    const flick = pulse(2.23, 2.34, 2.57, s) + 0.6 * pulse(2.46, 2.55, 2.71, s);
    if (flick) root.getObjectByName('earR')!.rotation.z -= flick * this.release * 0.41;
    if (notice) upperBody(root, lookUp, s, notice);
  }
}

// Raise the elbow clear of the pack before two small waves at the wrist.
// Ease the head in opposition and let the free hand settle on the hip.
const hello: Movement = s => {
  const arc = Math.sin((s - 0.93) * 12.8);
  const reach = ease(0.72, 1.06, s);
  const nod = pulse(0.83, 1.13, 1.52, s);
  return {
    torso: [-0.069, -0.084, -0.086 - 0.064 * nod],
    chest: [0.027, -0.056, 0.042],
    head: [0.154 + 0.054 * arc, -0.134, 0.128 - 0.121 * nod],
    armR: [-1.329 + 0.073 * arc, 0.068, 0.224 + 0.048 * arc],
    foreArmR: [-0.933 - 0.31 * reach + 0.29 * arc, 0, 0.166],
    handR: [-0.52 + 0.079 * arc, -1.26 - 0.16 * arc, 0.13 + 0.285 * arc],
    armL: [0.162, 0.124, -0.46],
    foreArmL: [-0.795, -0.05, 0.657],
  };
};
const checkDog: Movement = s => ({
  torso: [0.115, -0.29, -0.16],
  chest: [0, -0.055, -0.044],
  head: [0.122, -0.577, -0.123 - 0.136 * pulse(2.88, 3.05, 3.38, s)],
  armR: [-0.21, -0.025, 0.159],
  foreArmR: [-0.046, -0.22, 0.288],
  handR: [0.09, 0.16, -0.22],
  armL: [0.081, 0.12, -0.398],
  foreArmL: [-0.057, -0.115, 0.27],
});
const lookUp: Movement = s => ({
  head: [-0.09 - 0.205 * pulse(2.88, 3.43, 3.88, s), 0.876, 0.344],
});
