import type { BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { premultiplyRow } from '../skinnedCrowd';
import { ease, pulse } from './pose';

// The field mesh has one dominant bone and at most one other influence.
// Sample its actual silhouette once on load. The incoming fall can include
// a bounce, which would otherwise lift the whole body during the stand.
// `drawn` leaves out the hidden joint caps, which can be wider than a thin neck.
export function supportHeight(geometry: BufferGeometry, skinMatrices: Float32Array, drawn = false) {
  const points = geometry.getAttribute('position'),
    skin = geometry.getAttribute('_skin');
  const primary = geometry.getAttribute('_parts') ?? geometry.getAttribute('_part_index');
  const packed = geometry.getAttribute('_parts'),
    vein = drawn && !packed ? geometry.getAttribute('_vein') : undefined;
  const hidden = (i: number) => drawn && (packed ? packed.getW(i) : (vein?.getX(i) ?? 0)) >= 1024;
  const height = (offset: number, x: number, y: number, z: number) =>
    skinMatrices[offset + 1] * x + skinMatrices[offset + 5] * y + skinMatrices[offset + 9] * z + skinMatrices[offset + 13];
  let lowest = Infinity;
  for (let i = 0; i < points.count; i++) {
    if (hidden(i)) continue;
    const x = points.getX(i),
      y = points.getY(i),
      z = points.getZ(i),
      w = skin.getY(i);
    const main = height(primary.getX(i) * 16, x, y, z);
    const h = w ? main + (height(skin.getX(i) * 16, x, y, z) - main) * w : main;
    if (h < lowest) lowest = h;
  }
  return lowest;
}

type Rotate = (offset: number, x: number, y: number, z: number, children?: number[]) => void;

// Primates have a separate, authored rise. The other species are delivered
// with an upright gait in this slot. Recover through the same articulated
// poses used on the way down, with the head leading the push from the ground.
export function zooRecovery(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, rotate: Rotate) {
  const { parts, binds } = clip;
  if (!binds || !parts.includes('neck')) return;
  const width = parts.length * 16,
    skin = new Float32Array(width);
  const first = (name: (typeof infectedClips)[number]) => infectedClips.indexOf(name) * framesPerClip * width;
  const down = first('knockdown'),
    rise = first('get-up'),
    flung = first('flung'),
    idle = first('idle'),
    hurt = first('hurt');
  const head = parts.indexOf('head'),
    neck = parts.indexOf('neck'),
    tail = parts.indexOf('tail');
  const attached = ['jaw', 'trunk', 'trunkTip', 'earL', 'earR'].map(name => parts.indexOf(name)).filter(i => i >= 0);
  const throat = [head, ...attached];
  const elephant = parts.includes('trunk');
  const mass = elephant ? 0.52 : 1;
  matrices.copyWithin(hurt, idle, idle + width * framesPerClip);
  for (let i = 0; i < framesPerClip; i++) {
    const t = i / (framesPerClip - 1),
      row = rise + i * width,
      launch = flung + i * width;
    const source = down + (framesPerClip - 1 - i) * width;
    matrices.copyWithin(row, source, source + width);
    if (i === 0) continue;
    if (i === framesPerClip - 1) {
      matrices.copyWithin(row, idle, idle + width);
      continue;
    }
    const effort = pulse(0, 0.35, 0.79, t),
      settle = pulse(0.58, 0.8, 1, t);
    rotate(row + neck * 16, 0.109 * effort, 0.059 * effort, mass * (0.21 * effort - 0.127 * settle), throat);
    rotate(row + head * 16, -0.16 * effort, 0.083 * settle, 0.129 * effort - 0.069 * settle, attached);
    rotate(row + tail * 16, 0, 0.29 * pulse(0.13, 0.57, 1, t), -0.146 * settle);
    if (elephant) {
      const flap = pulse(0.23, 0.59, 0.95, t);
      rotate(row + parts.indexOf('trunk') * 16, 0, 0.076 * flap, -0.168 * flap, [parts.indexOf('trunkTip')]);
      rotate(row + parts.indexOf('earL') * 16, 0.22 * flap, 0, 0);
      rotate(row + parts.indexOf('earR') * 16, -0.22 * flap, 0, 0);
    }
    premultiplyRow(matrices, skin, binds, row, parts.length, 0);
    const drop = supportHeight(geometry, skin);
    const lift = mass * 0.168 * pulse(0, 0.28, 0.69, t);
    for (let j = 13; j < width; j += 16) {
      matrices[row + j] -= drop;
      matrices[launch + j] += lift;
    }
    rotate(launch + head * 16, 0.71 * lift, -0.9 * lift, 0.6 * lift, attached);
  }
}

/** The elephant's fitted feet ride a few centimetres over the road all through its gaits. It never leaves the
 * ground, so seat the lowest sole of every moving row. */
export function groundGait(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry) {
  const { parts, binds } = clip;
  if (!binds || !parts.includes('trunk')) return;
  const width = parts.length * 16,
    skin = new Float32Array(width);
  for (let frame = 0; frame < clip.frames; frame++) {
    if (!/walk|run|shamble|sprint|crawl|stagger-|frail|lurch/.test(infectedClips[Math.floor(frame / framesPerClip)] ?? '')) continue;
    const row = frame * width;
    premultiplyRow(matrices, skin, binds, row, parts.length, 0);
    const drop = supportHeight(geometry, skin, true);
    for (let j = 13; j < width; j += 16) matrices[row + j] -= drop;
  }
}

/** The imported roll was grounded on the old coat. At the end of each
 * fall, seat the fitted surface instead. This same row goes to the
 * instance pose palette and the frozen corpse page. */
export function settleFlank(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, rotate: Rotate) {
  const { parts, binds } = clip;
  if (!binds) return;
  const width = parts.length * 16,
    skin = new Float32Array(width);
  const elephant = parts.includes('trunk');
  const contactStart = 0.46,
    contactEnd = 0.86;
  for (const name of ['death-back', 'death-side', 'death-crumple'] as const) {
    const first = infectedClips.indexOf(name) * framesPerClip;
    for (let i = 0; i < framesPerClip; i++) {
      const t = i / (framesPerClip - 1),
        settle = ease(contactStart, contactEnd, t);
      if (!settle) continue;
      const row = (first + i) * width;
      const at = (joint: string) => row + parts.indexOf(joint) * 16;
      if (elephant) {
        // Tuck the lower ear against the cheek before it bears weight.
        // The broad ear and tip continue after the chest makes contact.
        const lag = ease(0.58, 0.98, t);
        rotate(at('earR'), 0, -1.23 * settle, 0);
        rotate(at('earL'), 0, 0.79 * lag, 0);
        rotate(at('trunk'), -0.568 * lag, 0, 0.165 * lag, [parts.indexOf('trunkTip')]);
        rotate(at('trunkTip'), 0.2 * lag, 0.26 * lag, 0);
      } else {
        // Relax the upper paws onto the groundward legs.
        for (const [leg, knee, paw] of [
          ['legFL', 'foreArmL', 'pawFL'],
          ['legBL', 'shinL', 'pawBL'],
        ]) {
          rotate(at(leg), -0.246 * settle, 0, 0, [parts.indexOf(knee), parts.indexOf(paw)]);
        }
        rotate(at('tail'), 0, 0.39 * settle, 0);
        // A lion's mane is wider than its flank. Tip the hip down,
        // keeping all the skinning joints on one rigid transform.
        const pitch = 0.081 * settle,
          c = Math.cos(pitch),
          s = Math.sin(pitch);
        for (let j = 0; j < width; j += 4) {
          const x = matrices[row + j],
            y = matrices[row + j + 1];
          matrices[row + j] = x * c - y * s;
          matrices[row + j + 1] = x * s + y * c;
        }
      }
      premultiplyRow(matrices, skin, binds, row, parts.length, 0);
      const lift = -supportHeight(geometry, skin) * settle;
      for (let j = 13; j < width; j += 16) matrices[row + j] += lift;
    }
  }
}
