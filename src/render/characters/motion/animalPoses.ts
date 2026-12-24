import { type BufferGeometry, Euler, Matrix4 } from 'three';
import { type CrowdClip } from '../../assets/crowd';
import { assetView } from '../../../assets/viewTraits';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { pulse, tau } from './pose';
import { poseApeFall } from './apeFall';
import { seatFists } from './seatFists';
import { groundGait, settleFlank, zooRecovery } from './animalRecovery';
import { houndPerformance, pack } from './houndPoses';
import { habitat, habitatMotion } from './speciesPoses';
import { birdPerformance } from './birdPoses';
import { zebraPerformance } from './zebraPoses';
import { elephantPerformance } from './elephantPoses';
import { lionPerformance, lionRows } from './lionPoses';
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

/** The long-necked grazers of the plain and the elephant: head, jaw and tail on their own phase, ears and trunk behind them. */
function savannaMotion(sick: boolean, parts: CrowdClip['parts'], rotate: ReturnType<typeof jointRotator>) {
  const [head, jaw, tail, neck, trunk, tip, earL, earR] = ['head', 'jaw', 'tail', 'neck', 'trunk', 'trunkTip', 'earL', 'earR'].map(name =>
    parts.indexOf(name),
  );
  const brow = trunk < 0 ? [jaw] : [jaw, earL, earR, trunk, tip];
  return (frame: number, name: string, t: number) => {
    const beat = t * tau,
      strike = name === 'swing',
      moving = /run|walk|sprint|shamble/.test(name),
      sprint = /run|sprint/.test(name);
    const signal = name === 'windup' ? pulse(0, 0.67, 1, t) : 0,
      snap = strike ? pulse(0, 0.2, 0.47, t) : 0,
      flinch = name === 'hurt' ? pulse(0, 0.22, 0.85, t) : 0;
    const glance = sprint ? 0.037 : moving ? 0.156 : name === 'windup' || strike ? 0.014 : 0.212;
    const tilt = (sick ? -0.079 : 0) + 0.032 * Math.sin(2 * beat - 0.63);
    const idx = (i: number) => (frame * parts.length + i) * 16;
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
    if (rear || lunge) rotate(idx(neck), 0, 0, 0.3 * rear - 0.42 * lunge, [head, ...brow]);
    rotate(
      idx(head),
      tilt * 0.66 + 0.139 * flinch,
      glance * glanceWeight * Math.sin(beat - 0.491),
      weight + 0.046 * Math.cos(beat * 2 - 0.25) + (gallop ? -0.116 : 0) - 0.236 * pull - 0.091 * signal + 0.112 * flinch,
      brow,
    );
    rotate(
      idx(jaw),
      0,
      0,
      (sick ? (large ? -0.114 : -0.07) : -0.022) -
        0.149 * signal -
        0.113 * pull -
        0.026 * Math.cos(beat - 0.81) -
        0.2 * rear +
        (bite ? 0.16 * pulse(0.2, 0.34, 0.6, strike ? t : 0) : 0),
    );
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
  };
}

// The species controller still supplies the live stalk, pounce and pin.
// Give the head, chin and tail their own phase on the original contact clock.
// Head offsets propagate to the jaw, exactly as they do on the armature.
export function animalPerformance<T extends CrowdClip>(clip: T, sick: boolean, model: string, geometry: BufferGeometry): T {
  if (waders.has(model)) return birdPerformance(clip, sick, geometry);
  if (sick && cats.has(model)) return lionPerformance(clip, new Float32Array(clip.matrices), geometry, !!assetView(model)?.maneless);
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
  const brow = trunk < 0 ? [jaw] : [jaw, earL, earR, trunk, tip];
  const rotate = jointRotator(parts, matrices);
  if (cats.has(model) || parts.includes('trunk')) settleFlank(clip, matrices, geometry, rotate);
  zooRecovery(clip, matrices, geometry, rotate);
  if (model.endsWith('.gorilla')) poseApeFall(clip, matrices, geometry);
  if (model.endsWith('.gorilla')) seatFists(clip, matrices, geometry);
  const secondary = habitat.has(model)
    ? habitatMotion(model, sick, parts, rotate)
    : trail.has(model)
      ? savannaMotion(sick, parts, rotate)
      : undefined;
  for (let frame = 0; frame < clip.frames; frame++) {
    const name = infectedClips[Math.floor(frame / framesPerClip)];
    if (!name || /die|death|flung|knockdown|get-up/.test(name)) continue;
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
    // The fitted mane hangs low. Lift the muzzle with the jaw on the same pivot.
    const muzzleLift = sick && cats.has(model) ? (sprint ? 0.21 : 0.39) : 0;
    rotate(
      idx(head),
      tilt + 0.243 * flinch,
      glance * Math.sin(beat - 0.41),
      muzzleLift + drive + 0.043 * Math.cos(beat * 2) - 0.154 * signal + 0.109 * snap,
      brow,
    );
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
  if (model.endsWith('.zebra')) return zebraPerformance(clip, matrices, geometry, !sick);
  // The healthy cat keeps the calm standing rows above and moves like the infected one.
  if (lionRows.has(model)) return lionPerformance(clip, matrices, geometry, model === 'amb.lioness', true);
  if (model.endsWith('.elephant')) return elephantPerformance(clip, matrices, geometry, !sick);
  return { ...clip, matrices };
}
