import { pulse } from '../characters/motion/pose';
import { parcelTilt } from '../characters/motion/startle';
/** Ears spring with the gait, then swivel forward on the companion's warning. */
export function ears(root: import('three').Object3D, time: number, speed: number, alert: boolean, t = 0, weight = 0) {
  for (const [side, k] of [['L',-1],['R',1]] as const) {
    const ear = root.getObjectByName('ear' + side)!;
    // Independent flicks settle tip-last. The warning posture overrides
    // play and walking bounce before any scripted attention is applied.
    const phase = ((time / 3.2 + k * 0.037) % 1 + 1) % 1;
    const flick = (pulse(0.53, 0.615, 0.73, phase) - 0.6 * pulse(0.7, 0.763, 0.876, phase)) * Math.max(0, 1 - speed);
    const bounce = Math.sin(time * 16 + k) * Math.min(0.15, speed * 0.048);
    ear.rotation.z = alert ? -0.31 : 0.06 + bounce + 0.336 * flick;
    ear.rotation.x = alert ? -k * 0.153 : k * (0.117 * Math.sin(time * 3 + k) + 0.253 * flick);
    ear.rotation.y = alert ? k * 0.095 : 0.174 * k * flick - 0.51 * bounce;
    if (weight) {
      const u = t + k * 4;
      ear.rotation.z -= weight * (0.36 * pulse(-18, 12, 45, u) + 0.29 * pulse(147, 161, 181, u));
      ear.rotation.x += weight * parcelTilt(t);
    }
    root.getObjectByName('eye' + side)!.scale.y = 1 - 0.91 * Math.max(0, 1 - Math.abs((time % 3.8) - 2.6) * 15);
  }
}
