import type { Object3D } from 'three';
import { ease, pulse, tau, type Pose, movementClip } from './pose';

export const dogTimings = {
  'corgi-idle': 3.2,
  'corgi-sit': 0.54,
  'corgi-scratch': 2,
  'corgi-walk': 0.72,
  'corgi-trot': 0.475,
  'corgi-gallop': 0.34,
  'corgi-stiffen': 0.39,
  'corgi-growl': 0.45,
  'corgi-bark': 0.52,
  'corgi-nervous': 1.86,
};
const gaitOffsets: Record<string, number[]> = {
  'corgi-walk': [0, 0.5, 0.75, 0.25],
  'corgi-trot': [0, 0.5, 0.5, 0],
  'corgi-gallop': [0, 0.1, 0.5, 0.6],
};
const paws = ['FL', 'FR', 'BL', 'BR'];

/** Use the same touchdown order as PawContacts. The corgi's body is the
 * parent of its shoulders. A taller hound rolls from a separate pelvic joint. */
function bound(name: string, t: number, hound: boolean): Pose {
  const phase = tau * t,
    running = name === 'corgi-gallop';
  const power = running ? 1 : name === 'corgi-trot' ? 0.61 : 0.23;
  const compression = Math.cos(phase * 2 - 0.8);
  const tilt = Math.sin(phase + 0.44);
  const bob = -0.018 + power * 0.017 - compression * (0.014 + power * 0.035);
  const arch = running ? -0.134 * Math.cos(phase + 0.03) : -0.019 * Math.sin(phase * 2);
  const rebound = Math.sin(phase * 2 - 0.84);
  const pose: Pose = {
    [hound ? 'hip' : 'body']: [0.052 * tilt, 0.054 * tilt, arch, 0, bob, 0.017 * tilt],
    head: [-0.031 * tilt, -0.028 * tilt, -0.67 * arch + 0.073 * Math.cos(phase * 2 - 0.8) - 0.081 * power],
    tail: [0, 0.345 * Math.sin(phase - 0.93), -0.27 + 0.2 * tilt + 0.123 * rebound],
    packSocket: [
      -0.099 * Math.sin(phase - 0.53),
      0,
      0.074 * compression + 0.072 * power * rebound,
      0,
      -0.018 * Math.cos(phase * 2 - 1.42),
      0,
    ],
    jaw: [0, 0, hound ? -0.16 - 0.09 * compression : -0.14 - 0.147 * power - 0.059 * compression],
    tongue: [0.108 * tilt, 0, 0.22 + 0.107 * compression],
    browL: [0.13, 0, 0, 0, 0.005 * tilt, 0],
    browR: [-0.13, 0, 0, 0, -0.005 * tilt, 0],
  };
  if (hound) pose.torso = [-0.07 * tilt, -0.08 * tilt, -0.52 * arch];
  for (const [i, suffix] of paws.entries()) {
    const front = i < 2,
      side = suffix[1];
    const u = (t + gaitOffsets[name][i]) % 1;
    const knee = pulse(0.2, 0.565, 0.94, u) * (front ? 1 : -1) * (0.44 + power * 0.54);
    const reach = (0.31 + 0.484 * power) * Math.cos(tau * u + 0.82);
    const swing = reach - knee * 0.52;
    pose['leg' + suffix] = [i % 2 ? -0.044 : 0.044, 0, swing - arch];
    pose[(front ? 'foreArm' : 'shin') + side] = [0, 0, knee];
    pose[hound ? (front ? 'hand' : 'foot') + side : 'paw' + suffix] = [0, 0, -swing - knee - 0.24 * pulse(0.23, 0.55, 0.83, u)];
  }
  return pose;
}

function watch(name: string, t: number, hound: boolean, fitted = false): Pose {
  const beat = t * tau;
  const sit = name === 'corgi-scratch' ? 1 : name === 'corgi-sit' ? ease(0, 0.84, t) : 0;
  // The fitted rump rests lower than the donor's. Leave room for
  // the hindquarters to rotate down as the chest comes up.
  const sitDrop = hound ? 0.225 : fitted ? 0.058 : 0.124;
  const ready = name === 'corgi-stiffen' ? ease(0, 0.55, t) : 0;
  const growl = name === 'corgi-growl' ? 1 : 0;
  const shy = name === 'corgi-nervous' ? 1 : 0;
  const bark = name === 'corgi-bark' ? pulse(0.1, 0.284, 0.7, t) + 0.53 * pulse(0.6, 0.74, 1, t) : 0;
  const sniff = name === 'corgi-idle' ? pulse(0.13, 0.25, 0.5, t) + 0.58 * pulse(0.52, 0.61, 0.8, t) : 0;
  const sway = Math.sin(beat),
    breath = Math.sin(beat * 2);
  const effort = growl + bark;
  // A little play bow with a delayed cock of the head. Front paws
  // stay planted and the short tail leads the spring out of the bow.
  const bow = !hound && name === 'corgi-idle' ? pulse(0.44, 0.61, 0.83, t) : 0;
  const cock = !hound && name === 'corgi-idle' ? pulse(0.62, 0.824, 0.985, t) : 0;
  const dip = 0.036 * bow + 0.026 * sniff + 0.033 * effort + 0.054 * shy;
  const pitch = -0.142 * bow + 0.255 * sit + 0.08 * ready - 0.096 * growl + 0.12 * bark - 0.054 * shy;
  const p: Pose = {
    [hound ? 'hip' : 'body']: [
      0.021 * sway - 0.08 * shy * sway,
      0.06 * sway * shy,
      pitch,
      -0.064 * sit + 0.036 * effort,
      -0.014 - dip + 0.009 * breath - sit * sitDrop,
      0,
    ],
    head: [
      0.153 * sniff + 0.04 * sway - 0.246 * cock,
      -0.35 * sniff + shy * 0.43 * sway,
      0.229 * bow + 0.138 * cock - 0.28 * sniff - 0.205 * sit + 0.127 * ready + 0.21 * bark + 0.048 * breath + 0.053 * growl * breath,
    ],
    tail: [
      0,
      (0.59 + 0.225 * bow - 0.44 * ready - 0.27 * shy) * Math.sin(beat * (name === 'corgi-idle' ? 5 : 2)),
      -0.36 * bow + 0.11 * ready + 0.54 * shy + 0.18 * growl - 0.14 * sit,
    ],
    packSocket: [0, 0.033 * sway, -0.09 * sit - 0.083 * bark, 0, 0.006 * breath, 0],
    jaw: [0, 0, -0.03 - 0.49 * bark - (0.193 + 0.027 * breath) * growl - 0.101 * sniff],
    tongue: [0, 0, 0.28 * bark + 0.11 * growl],
    browL: [0.48 * effort - 0.39 * shy, 0, 0, 0, 0.017 * ready + 0.013 * sniff, 0],
    browR: [-0.48 * effort + 0.39 * shy, 0, 0, 0, 0.017 * ready - 0.006 * effort, 0],
  };
  for (const [i, suffix] of paws.entries()) {
    const side = suffix[1],
      k = i % 2 ? 1 : -1,
      front = i < 2;
    const recoil = effort * (front ? -0.14 : 0.09);
    const lift = shy * pulse(0.23, 0.38, 0.77, (t + (i % 2) * 0.5) % 1) * (front ? 1 : 0);
    const fold = front ? -0.14 * sit + 0.515 * lift : 1.21 * sit;
    const bend = front ? -0.37 * lift : -1.26 * sit;
    p['leg' + suffix] = [-0.087 * k * (shy + effort), 0, fold - pitch + recoil];
    p[(front ? 'foreArm' : 'shin') + side] = [0, 0, bend];
    p[hound ? (front ? 'hand' : 'foot') + side : 'paw' + suffix] = [0, 0, -bend - fold - recoil];
  }
  if (name === 'corgi-scratch') {
    // Stay seated, tip the right ear toward the lifted hind foot.
    const lift = ease(0.06, 0.24, t) * (1 - ease(0.76, 0.94, t));
    const kick = lift * Math.sin(beat * 7);
    p.head[0] += 0.36 * lift + 0.055 * kick;
    p.head[1] -= 0.48 * lift;
    p.head[2] -= 0.37 * lift;
    p.legBR[0] -= 0.62 * lift;
    p.legBR[2] += 0.68 * lift + 0.33 * kick;
    p.shinR[2] += 0.55 * lift - 0.14 * kick;
  }
  return p;
}

export function dogClip(root: Object3D, name: string) {
  const hound = !!root.getObjectByName('hip');
  const sample = gaitOffsets[name] ? bound : watch;
  const size = root.getObjectByName('root')?.userData.companionScale ?? 1;
  return movementClip(root, name, dogTimings[name as keyof typeof dogTimings], t => {
    const pose = sample(name, t, hound, size !== 1);
    // Linear offsets in these clips are expressed in the donor's metres.
    if (size !== 1)
      for (const joint of Object.values(pose))
        for (let i = 3; i < joint.length; i++) joint[i] = (joint[i] ?? 0) * size;
    return pose;
  });
}
