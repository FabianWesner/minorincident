import { Euler, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { softenWrists } from './softWrists';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, alphaCrowdClips } from '../crowdClipNames';
import { layLap, layPanel, sinkSkirt } from './apron';
import { clearRoad, gatherSwing, raiseClaws, supportCrawler } from './crawler';
import { poseBulkyBody } from './bulkyBody';
import { poseKneeCrawl, shareArmTwist, steadyArmRoll, poseSitUp, poseSlightAlpha } from './slightAlpha';
import { poseCrouched } from './crouched';
import { ease, pulse, tau } from './pose';

import { carriageOf } from './carriage';
import { assetView, motionView } from '../../../assets/viewTraits';
export { streetInfected, specialInfected } from './carriage';

import { faceElevation } from '../facialMotion';

// The baked rows are joint-world transforms. Rotate whole chains about their
// current pivot in actor coordinates. Preserve the planted feet on the upright rigs.
// The live renderer still supplies gait distance, contact reach and the blend.
export function streetPerformance<T extends CrowdClip>(clip: T, model: string, geometry?: BufferGeometry): T {
  const [side, cant, drag, strike, fit] = carriageOf(model);
  const crawler = strike === 'crawl',
    howler = strike === 'scream';
  const matrices = steadyShins(clip);
  const { arms, head, torso } = upperBody(clip);
  const delta = new Matrix4(),
    joint = new Matrix4(),
    turnChain = chainTurner(matrices);
  let base = 0;
  const rotate = (chain: number[], start: number, roll: number, yaw: number, pitch: number) => turnChain(base, chain, start, roll, yaw, pitch);
  const elevation = faceElevation(model),
    swing = motionView(clip, model)?.armSwing;
  for (let frame = 0; frame < clip.frames; frame++) {
    base = frame * clip.parts.length * 16;
    const name = alphaCrowdClips[Math.floor(frame / framesPerClip)];
    if (!name || /^(zebra|dog|npc|civ)/.test(name)) continue;
    // The wide-hung arms of a heavy body belong to its fit in every clip, also while it turns.
    if (fit && fit.shoulderInset < 0) insetArms(matrices, base, torso[0], arms, fit.shoulderInset);
    if (name.startsWith('infection')) continue;
    const t = (frame % framesPerClip) / (framesPerClip - 1),
      beat = t * tau;
    if (fit && fit.shoulderInset > 0) insetArms(matrices, base, torso[0], arms, fit.shoulderInset);
    if (name.startsWith('alpha-')) {
      // Retain every authored strike and landing. Let the gaze anticipate
      // the shoulders and the wrists trail the deceleration.
      const lead = pulse(0, 0.19, 0.44, t),
        tail = pulse(0.81, 0.898, 1, t);
      rotate(head, 0, -side * cant * tail, side * 0.18 * lead, 0.21 * lead - 0.17 * tail);
      levelHead(matrices, base, head[0], elevation, 1, joint, delta);
      for (const arm of arms) rotate(arm, 2, 0, 0, drag * (0.32 * tail - 0.16 * lead));
      continue;
    }
    const laying = /die|death|knockdown|flung|get-up/.test(name);
    const startle = /hurt|stagger/.test(name);
    const sprint = /run|sprint/.test(name);
    const stride = sprint || /lurch|frail|shamble|walk/.test(name);
    const reach = name === 'windup';
    const brace = reach ? pulse(0, 0.78, 1, t) : 0;
    const settling = name === 'get-up' ? ease(0.49, 1, t) : laying ? 1 - ease(0.04, 0.44, t) : 1;
    const echo = laying && name !== 'get-up' ? pulse(0, 0.16, 0.51, t) : startle ? pulse(0, 0.19, 0.81, t) : 0;
    const direction = name === 'stagger-left' ? -1 : name === 'stagger-right' ? 1 : side;
    const pace = stride ? Math.sin(beat) * side : 0;
    const cock = settling * side * cant;
    const sway = (stride ? 0.122 : 0.048) * Math.sin(beat - 0.69);
    const [roll, wobble] = bellyRoll(stride && motionView(clip, model)?.heavyBelly, beat);
    const glance = (name === 'infected-search' ? 0.44 : stride ? 0.133 : 0.087) * Math.sin(beat - 0.83);
    if (crawler || name === 'crawl') {
      // The palms are the supporting feet here. Keep the arm chains intact.
      if (crawler) rotate(head, 0, cock + sway * settling, glance * settling, 0.12 * settling + 0.27 * brace + 0.32 * echo);
      continue;
    }
    // Open the front of the hoodie to the follow camera without changing foot contact.
    const upright = ((sprint || name === 'infected-lurch' ? fit?.rushing : undefined) ?? fit?.upright ?? 0) * settling;
    const inhale = howler ? settling * (0.16 + 0.061 * Math.cos(beat)) + 0.18 * brace : 0;
    rotate(
      torso,
      0,
      cock * 0.44 + settling * sway * 0.38 + direction * 0.16 * echo + roll,
      0.124 * pace + side * 0.18 * brace,
      settling * (-0.064 + 0.043 * Math.cos(beat * 2)) + 0.162 * brace + 0.128 * echo + inhale + upright + wobble,
    );
    rotate(
      head,
      0,
      cock + settling * sway - 0.22 * direction * echo,
      settling * glance - 0.29 * direction * echo,
      settling * (0.072 + 0.063 * Math.sin(2 * beat - 0.95)) - 0.23 * brace + 0.271 * echo + inhale - upright * 0.75,
    );
    levelHead(matrices, base, head[0], elevation, settling, joint, delta);
    for (let i = 0; i < 2; i++) {
      const k = i === 0 ? -1 : 1,
        lead = k === side;
      const arm = arms[i];
      const lift = stride ? (sprint ? 0.15 : 0.37) + (lead ? 0.18 : -0.26) + k * (swing ?? 0.137) * Math.sin(beat - 0.6) : lead ? 0.142 : -0.046;
      const hang = (fit?.hang ?? 0) * settling;
      const bent = (fit?.bent?.[lead ? 0 : 1] ?? 0) * settling;
      const curl = settling * drag * (lead ? 0.38 : 0.136) + bent;
      rotate(
        arm,
        0,
        (hang - 0.074 * settling) * k - k * inhale * 1.8,
        0.092 * k * pace,
        settling * drag * lift + (lead ? 0.41 : -0.19) * brace - 0.181 * echo,
      );
      rotate(arm, 1, (0.072 * settling - 0.25 * bent) * k, -k * 0.162 * brace, curl - hang * 1.3 + 0.173 * k * pace + 0.32 * echo + 0.32 * brace);
      rotate(
        arm,
        2,
        -0.163 * settling * k,
        0.118 * k * settling,
        -0.23 * settling + drag * 0.173 * Math.sin(beat - 1.42) * settling - 0.36 * echo,
      );
    }
  }
  finishStance(clip, matrices, model, torso, arms, geometry);
  const cloth = assetView(model);
  if (cloth?.spreadApron) layLap(clip, matrices, alphaCrowdClips);
  if (cloth?.lapApron) layPanel(clip, matrices);
  if (cloth?.hangingSkirt) sinkSkirt(clip, matrices);
  return { ...clip, matrices };
}

/** Turns a chain of one pose row about its joint `start`, with everything further out. */
function chainTurner(matrices: Float32Array) {
  const delta = new Matrix4(),
    joint = new Matrix4(),
    origin = new Vector3(),
    offset = new Vector3(),
    angles = new Euler(0, 0, 0, 'YXZ');
  return (base: number, chain: number[], start: number, roll: number, yaw: number, pitch: number) => {
    if (chain[start] < 0) return;
    origin.setFromMatrixPosition(joint.fromArray(matrices, base + chain[start] * 16));
    delta.makeRotationFromEuler(angles.set(roll, yaw, pitch));
    delta.setPosition(offset.copy(origin).sub(origin.applyMatrix4(delta)));
    for (let i = start; i < chain.length; i++) {
      if (chain[i] < 0) continue;
      const index = base + chain[i] * 16;
      joint.fromArray(matrices, index).premultiply(delta).toArray(matrices, index);
    }
  };
}

// A heavy belly rolls wide over each step and settles late after each landing.
function bellyRoll(rolling: boolean | undefined, beat: number) {
  return rolling ? [0.085 * Math.sin(beat - 0.3), 0.045 * Math.sin(2 * beat - 1.9)] : [0, 0];
}

function finishStance(
  clip: CrowdClip,
  matrices: Float32Array,
  model: string,
  torso: number[],
  arms: number[][],
  geometry?: BufferGeometry,
) {
  const [, , , strike, fit] = carriageOf(model);
  const traits = motionView(clip, model);
  const dragged = traits?.kneeCrawl === 'dragged';
  if (strike === 'crawl') {
    supportCrawler(clip, matrices);
    gatherSwing(clip, matrices);
    raiseClaws(clip, matrices);
    if (geometry) clearRoad(clip, matrices, geometry);
  }
  if (fit?.slight) {
    poseSlightAlpha(clip, matrices);
    limitNod(clip, matrices, faceElevation(model));
  }
  const crouched = traits?.crouched;
  if (crouched) poseCrouched(clip, matrices, crouched === 'wide');
  // Slight Alphas and turnout crews already author their own crawl rows.
  if (crouched !== true && geometry && !fit?.slight && !traits?.turnoutGear && traits?.kneeCrawl && traits?.kneeCrawl !== 'fists') {
    // A short woman crawls with a level back.
    // A hanging belly sways lower than the pose it is measured in.
    if (dragged) poseBulkyBody(clip, matrices, geometry, traits?.heavyBelly ? 0.034 : undefined);
    else if (traits?.kneeCrawl === 'broad') poseKneeCrawl(clip, matrices, geometry, 0.8, 0.44, -0.45);
    else poseKneeCrawl(clip, matrices, geometry, traits?.headSinkM && traits?.limpFalls !== 'heels' ? 0.33 : undefined, undefined, undefined, traits?.palmForeArm, traits?.crawlStretch);
    if (clip.straightPalms || traits?.straightPalms) steadyArmRoll(clip, matrices);
    if (traits?.crawlStretch) shareArmTwist(clip, matrices);
  }
  if (clip.wristBend) for (let frame = 0; frame < clip.frames; frame++) softenWrists(matrices, clip, frame * clip.parts.length * 16);
  // A broad body squats higher over its thick thighs.
  const seat = traits?.kneeCrawl === 'broad' ? 1.45 : 1;
  const kneeFold = traits?.kneeFold;
  // Her authored rise stands up on one leg.
  if (traits?.limpFalls && !dragged) poseSitUp(clip, matrices, seat, kneeFold);
  if (traits?.chinUp) raiseChin(matrices, clip.parts.length * 16, clip.parts.indexOf('head'));
  const eased = clip.ownStrikes?.eased ?? traits?.easedStrikes;
  if (eased) easeStrikes(matrices, clip.parts.length * 16, torso, traits?.heavyBelly, eased === 'long');
  if (traits?.heavyBelly) {
    heaveArms(matrices, clip, arms);
    craneNeck(matrices, clip, torso[0]);
    // Folding over such a belly drives the head through it.
    const row = framesPerClip * clip.parts.length * 16,
      side = alphaCrowdClips.indexOf('death-side') * row,
      crumple = alphaCrowdClips.indexOf('death-crumple') * row;
    if (side >= 0 && crumple >= 0 && Math.max(side, crumple) + row <= matrices.length) matrices.copyWithin(crumple, side, side + row);
  }
}

function raiseChin(matrices: Float32Array, size: number, head: number) {
  const first = alphaCrowdClips.indexOf('hurt') * framesPerClip,
    m = new Matrix4(),
    turn = new Matrix4();
  if (first < 0 || head < 0 || (first + framesPerClip) * size > matrices.length) return;
  for (let f = 1; f < framesPerClip - 1; f++) {
    const at = (first + f) * size + head * 16,
      joint = m.fromArray(matrices, at).elements.slice(12, 15);
    const up = Math.sin((Math.PI * f) / (framesPerClip - 1)) ** 0.6;
    m.setPosition(0, 0, 0).premultiply(turn.makeRotationZ(0.5 * up));
    m.setPosition(joint[0] + 0.05 * up, joint[1] + 0.06 * up, joint[2]).toArray(matrices, at);
  }
}

const abrupt = ['swing', 'hurt', 'flung', 'stagger-left', 'stagger-right'] as const;

// Spread the fastest snaps over neighbouring samples. Only the upper body:
// planted feet and the row where a move starts and ends stay as authored.
function easeStrikes(matrices: Float32Array, size: number, chain: number[], massive = false, long = false) {
  // A massive body answers slower still, also when it is knocked over.
  for (const name of massive ? ([...abrupt, 'knockdown'] as const) : abrupt) {
    const start = alphaCrowdClips.indexOf(name) * framesPerClip;
    // His thrown body has settled its shoes on the road already.
    if (start < 0 || (long && name === 'flung') || (start + framesPerClip) * size > matrices.length) continue;
    for (let pass = 0; pass < (massive ? 5 : long && name === 'swing' ? 9 : 3); pass++) {
      const from = matrices.slice(start * size, (start + framesPerClip) * size);
      for (let i = 1; i < framesPerClip - 1; i++)
        for (const part of chain) {
          if (part < 0) continue;
          for (let k = i * size + part * 16, end = k + 16; k < end; k++)
            matrices[start * size + k] = 0.25 * from[k - size] + 0.5 * from[k] + 0.25 * from[k + size];
        }
    }
  }
}

// A nearly folded leg leaves the baked shin without a stable direction: it flips over within a
// few rows of a stride and draws the boot as a blade. Turn steadily across the flipped span instead.
function steadyShins(clip: CrowdClip) {
  const matrices = new Float32Array(clip.matrices);
  const stride = clip.parts.length * 16,
    m = new Matrix4(),
    at = new Vector3(),
    size = new Vector3();
  const read = (offset: number) => {
    const q = new Quaternion();
    m.fromArray(matrices, offset).decompose(at, q, size);
    return q;
  };
  for (const [c, name] of alphaCrowdClips.entries()) {
    if (!/shamble|walk|run|sprint|lurch|frail/.test(name) || /^(zebra|dog|npc|civ|infection)/.test(name)) continue;
    if ((c + 1) * framesPerClip > clip.frames) continue;
    for (const part of [clip.parts.indexOf('shinL'), clip.parts.indexOf('shinR')]) {
      if (part < 0) continue;
      const row = (f: number) => (c * framesPerClip + f) * stride + part * 16;
      let first = -1,
        last = -1;
      for (let f = 1; f < framesPerClip; f++)
        if (read(row(f - 1)).angleTo(read(row(f))) > 0.6) {
          if (first < 0) first = f - 1;
          last = f;
        }
      if (first < 0) continue;
      const from = read(row(first)),
        to = read(row(last));
      for (let f = first + 1; f < last; f++) {
        const q = from.clone().slerp(to, (f - first) / (last - first));
        read(row(f));
        m.compose(at, q, size).toArray(matrices, row(f));
      }
    }
  }
  return matrices;
}

// The heavy arm gathers speed: spread the blow of the swing over neighbouring samples.
function heaveArms(matrices: Float32Array, clip: CrowdClip, arms: number[][]) {
  const first = alphaCrowdClips.indexOf('swing') * framesPerClip;
  if (first < 0 || first + framesPerClip > clip.frames) return;
  const stride = clip.parts.length * 16;
  const source = matrices.slice(first * stride, (first + framesPerClip) * stride);
  const weights = [1, 2, 3, 2, 1];
  // Both ends stay as authored, so the clip still joins windup and rest.
  for (let frame = 1; frame < framesPerClip - 1; frame++)
    for (const part of arms.flat()) {
      if (part < 0) continue;
      for (let k = 0; k < 16; k++) {
        let sum = 0;
        for (let i = 0; i < weights.length; i++) {
          const other = Math.max(0, Math.min(framesPerClip - 1, frame + i - 2));
          sum += weights[i] * source[other * stride + part * 16 + k];
        }
        matrices[(first + frame) * stride + part * 16 + k] = sum / 9;
      }
    }
}

// Shoulders that thick close over the cheeks of a head bent back between them: folded forward or
// on all fours he cranes it out along the spine.
function craneNeck(matrices: Float32Array, clip: CrowdClip, torso: number) {
  const head = clip.parts.indexOf('head');
  if (head < 0 || torso < 0) return;
  for (let base = 0; base < matrices.length; base += clip.parts.length * 16) {
    const spine = base + torso * 16,
      out = 0.12 * ease(0.2, 0.55, -matrices[spine + 1]);
    for (let k = 0; k < 3; k++) matrices[base + head * 16 + 12 + k] += matrices[spine + 4 + k] * out;
  }
}

// Translate the entire chain in torso space once per baked sample.
// The offset follows the animated spine, preserving forearm and wrist lengths.
function insetArms(matrices: Float32Array, base: number, torso: number, arms: number[][], inset: number) {
  const axis = base + torso * 16 + 8;
  for (const [i, chain] of arms.entries()) {
    const shift = i === 0 ? inset : -inset;
    for (const part of chain) {
      if (part < 0) continue;
      const translation = base + part * 16 + 12;
      for (let k = 0; k < 3; k++) matrices[translation + k] += matrices[axis + k] * shift;
    }
  }
}

/** How far a head may drop its face below level, radians. */
const deepestNod = -0.2;

/** Softened blows turn the head between two rows, which can carry the face a hair below the deepest nod. */
function limitNod(clip: CrowdClip, matrices: Float32Array, elevation: number) {
  const joint = new Matrix4(),
    turn = new Matrix4();
  for (const [i, name] of alphaCrowdClips.entries()) {
    if (!name.startsWith('alpha-')) continue;
    for (let frame = i * framesPerClip; frame < Math.min(clip.frames, (i + 1) * framesPerClip); frame++) {
      const at = (frame * clip.parts.length + clip.parts.indexOf('head')) * 16,
        over = deepestNod - elevation - Math.atan2(matrices[at + 1], matrices[at + 5]);
      if (over > 0) joint.fromArray(matrices, at).multiply(turn.makeRotationZ(over)).toArray(matrices, at);
    }
  }
}

// Counter the animated chest and the upward pitch of the painted face in bind space.
function levelHead(matrices: Float32Array, base: number, head: number, elevation: number, weight: number, joint: Matrix4, delta: Matrix4) {
  if (!elevation || head < 0 || !weight) return;
  const index = base + head * 16;
  joint.fromArray(matrices, index);
  const m = joint.elements;
  // The face rotates about local Z. Project world up into that plane so
  // a sideways cant does not turn a level nod into an upward glance.
  const pitch = Math.atan2(m[1], m[5]);
  const nod = Math.min(0, Math.max(deepestNod, pitch * 0.22 - 0.065));
  joint.multiply(delta.makeRotationZ((nod - elevation - pitch) * weight)).toArray(matrices, index);
}

function upperBody(clip: CrowdClip) {
  const arms = ['L', 'R'].map(s => ['arm', 'foreArm', 'hand', 'weaponSocket'].map(n => clip.parts.indexOf(n + s)));
  const head = [clip.parts.indexOf('head')];
  const torso = [clip.parts.indexOf('torso'), ...head, ...arms.flat(), clip.parts.indexOf('backpackSocket')];
  return { arms, head, torso };
}
