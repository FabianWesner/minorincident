import { type BufferGeometry, Euler, Matrix4 } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { ease, pulse, tau } from './pose';
import { groundGait, settleFlank, zooRecovery } from './animalRecovery';
import { houndPerformance, pack } from './houndPoses';
import { habitat, habitatMotion } from './speciesPoses';
import { birdPerformance } from './birdPoses';
import { zebraPerformance } from './zebraPoses';
import { elephantPerformance } from './elephantPoses';
export { habitat, pack };
export const cats = new Set(['amb.lion', 'amb.lioness', 'inf.lion', 'inf.lioness']);

export const trail = new Set(['amb.zebra', 'inf.zebra', 'amb.elephant', 'inf.elephant']);
export const waders = new Set(['amb.flamingo', 'inf.flamingo']);
export const fittedAnimals = new Set([...cats, ...trail, ...habitat, ...pack, ...waders]);

function jointRotator(parts: CrowdClip['parts'], matrices: Float32Array) {
  const current = new Matrix4(),
    delta = new Matrix4(),
    inverse = new Matrix4();
  return (index: number, x: number, y: number, z: number, children?: number[]) => {
    current.fromArray(matrices, index);
    inverse.copy(current).invert();
    current.multiply(delta.makeRotationFromEuler(new Euler(x, y, z, 'YXZ'))).toArray(matrices, index);
    if (children) {
      delta.multiplyMatrices(current, inverse);
      for (const part of children) {
        const child = index - (index % (parts.length * 16)) + part * 16;
        current.fromArray(matrices, child).premultiply(delta).toArray(matrices, child);
      }
    }
  };
}

const side = (name: string) => (name === 'stagger-left' ? 1 : -1);

/** The lion's legs fold as it lands on its flank, and turning goes through that same fall and back up. */
function lionFalls(clip: CrowdClip, matrices: Float32Array, rotate: ReturnType<typeof jointRotator>) {
  const { parts } = clip,
    width = parts.length * 16;
  const row = (name: (typeof infectedClips)[number], frame: number) => (infectedClips.indexOf(name) * framesPerClip + frame) * width;
  for (const name of ['death-back', 'death-side', 'death-crumple', 'die'] as const) {
    if (infectedClips.indexOf(name) < 0) continue;
    for (let i = 0; i < framesPerClip; i++) {
      const fold = ease(0.35, 1, i / (framesPerClip - 1));
      for (const [joint, paw, angle] of [
        ['foreArmL', 'pawFL', -0.9],
        ['foreArmR', 'pawFR', -0.45],
        ['shinL', 'pawBL', 0.7],
        ['shinR', 'pawBR', 0.35],
      ] as const)
        rotate(row(name, i) + parts.indexOf(joint) * 16, 0, 0, angle * fold, [parts.indexOf(paw)]);
    }
  }
  for (let i = 0; i < framesPerClip; i++) {
    const down = row('death-side', i),
      back = row('death-side', framesPerClip - 1 - i);
    matrices.copyWithin(row('infection-collapse', i), down, down + width);
    matrices.copyWithin(row('infection-rise', i), back, back + width);
  }
}

// The species controller still supplies the live stalk, pounce and pin.
// Give the head, chin and tail their own phase on the original contact clock.
// Head offsets propagate to the jaw, exactly as they do on the armature.
export function animalPerformance<T extends CrowdClip>(clip: T, sick: boolean, model: string, geometry: BufferGeometry): T {
  if (waders.has(model)) return birdPerformance(clip, sick, geometry);
  if (pack.has(model)) return houndPerformance(clip, geometry);
  const { parts } = clip;
  const matrices = new Float32Array(clip.matrices);
  const head = parts.indexOf('head'),
    jaw = parts.indexOf('jaw'),
    tail = parts.indexOf('tail');
  const trunk = parts.indexOf('trunk'),
    tip = parts.indexOf('trunkTip'),
    earL = parts.indexOf('earL'),
    earR = parts.indexOf('earR');
  const savanna = trail.has(model);
  const brow = trunk < 0 ? [jaw] : [jaw, earL, earR, trunk, tip];
  const rotate = jointRotator(parts, matrices);
  if (cats.has(model) || parts.includes('trunk')) settleFlank(clip, matrices, geometry, rotate);
  zooRecovery(clip, matrices, geometry, rotate);
  if (model === 'inf.lion') lionFalls(clip, matrices, rotate);
  const secondary = habitat.has(model) ? habitatMotion(model, sick, parts, rotate) : undefined;
  for (let frame = 0; frame < clip.frames; frame++) {
    const name = infectedClips[Math.floor(frame / framesPerClip)];
    if (!name || /die|death|flung|knockdown|get-up/.test(name)) continue;
    if (model === 'inf.lion' && /infection-(collapse|rise)/.test(name)) continue;
    const t = (frame % framesPerClip) / (framesPerClip - 1),
      beat = t * tau;
    if (secondary) {
      secondary(frame, name, t);
      continue;
    }
    const wind = name === 'windup',
      strike = name === 'swing',
      hurt = name === 'hurt';
    const moving = /run|walk|sprint|shamble/.test(name);
    const signal = wind ? pulse(0, 0.67, 1, t) : 0;
    const snap = strike ? pulse(0, 0.2, 0.47, t) : 0;
    const flinch = hurt ? pulse(0, 0.22, 0.85, t) : 0;
    const sprint = /run|sprint/.test(name);
    const glance = sprint ? 0.037 : moving ? 0.156 : wind || strike ? 0.014 : 0.212;
    const drive = sprint ? -0.141 + 0.087 * Math.cos(beat * 2 - 0.73) : 0;
    const tilt = (sick ? -0.079 : 0) + 0.032 * Math.sin(2 * beat - 0.63);
    const idx = (i: number) => (frame * parts.length + i) * 16;
    if (savanna) {
      const large = trunk >= 0,
        gallop = sprint || name === 'zebra-stampede';
      const pull = name === 'zebra-rear-kick' ? pulse(0, 0.29, 0.61, t) : 0;
      // The infected zebra bites: draw the head up with the jaws wide, then drive it forward and down.
      const bite = sick && !large;
      const rear = bite ? signal : 0,
        lunge = bite ? snap : 0;
      const glanceWeight = large ? 0.48 : 0.93;
      // The infected zebra carries its head high enough to show the open mouth.
      const weight = sick ? (large ? -0.093 : 0.03) : 0.043;
      if (rear || lunge) rotate(idx(parts.indexOf('neck')), 0, 0, 0.3 * rear - 0.42 * lunge, [head, ...brow]);
      rotate(
        idx(head),
        tilt * 0.66 + 0.139 * flinch,
        glance * glanceWeight * Math.sin(beat - 0.491),
        weight + 0.046 * Math.cos(beat * 2 - 0.25) + (gallop ? -0.116 : 0) - 0.236 * pull - 0.091 * signal + 0.112 * flinch,
        brow,
      );
      rotate(idx(jaw), 0, 0, (sick ? (large ? -0.114 : -0.07) : -0.022) - 0.149 * signal - 0.113 * pull - 0.026 * Math.cos(beat - 0.81) - 0.2 * rear + (bite ? 0.16 * pulse(0.2, 0.34, 0.6, strike ? t : 0) : 0));
      rotate(
        idx(tail),
        0.037 * Math.sin(beat),
        0.361 * Math.sin(beat - 0.93),
        (gallop ? -0.341 : 0) - 0.52 * pull + 0.101 * Math.sin(beat * 2 - 0.26),
      );
      if (large) {
        const flap = 0.107 * Math.sin(beat - 0.562) + 0.162 * flinch + 0.21 * signal;
        rotate(idx(earL), flap, -0.32 * flap, 0.082 * Math.cos(beat));
        rotate(idx(earR), -flap, 0.32 * flap, 0.082 * Math.cos(beat - 0.318));
        rotate(idx(trunk), 0.084 * Math.sin(beat), 0.077 * Math.sin(beat - 0.428), 0.067 * Math.cos(beat - 0.949), [tip]);
        rotate(idx(tip), 0.073 * Math.sin(beat - 0.256), 0, 0.238 * Math.sin(beat - 1.228) - 0.161 * signal);
      }
      continue;
    }
    // The fitted mane hangs low. Lift the muzzle with the jaw on the same pivot.
    // The infected lion's modelled face already looks ahead.
    const muzzleLift = sick && cats.has(model) ? (model === 'inf.lion' ? 0.08 : sprint ? 0.21 : 0.39) : 0;
    rotate(
      idx(head),
      tilt + 0.243 * flinch,
      glance * Math.sin(beat - 0.41),
      muzzleLift + drive + 0.043 * Math.cos(beat * 2) - 0.154 * signal + 0.109 * snap,
      brow,
    );
    // The lion reels to the side it was hit from.
    if (model === 'inf.lion' && /^stagger-/.test(name))
      rotate(idx(head), 0.3 * side(name) * pulse(0, 0.35, 1, t), 0.5 * side(name) * pulse(0, 0.35, 1, t), 0, brow);
    rotate(idx(jaw), 0, 0, -0.057 - (sick ? 0.102 : 0) - 0.264 * signal + 0.128 * snap - 0.046 * Math.cos(beat * 2 - 0.62));
    rotate(
      idx(tail),
      0.068 * Math.sin(beat),
      (0.205 + 0.251 * signal + (sprint ? 0.063 : 0)) * Math.sin(beat - 0.91),
      (sprint ? 0.311 : 0) + 0.082 * Math.cos(beat * 2) - 0.338 * snap,
    );
  }
  groundGait(clip, matrices, geometry);
  // The infected zebra re-authors its moving and falling rows on top of the standing ones above.
  if (model === 'inf.zebra') return zebraPerformance(clip, matrices, geometry);
  if (model === 'inf.elephant') return elephantPerformance(clip, matrices, geometry);
  return { ...clip, matrices };
}
