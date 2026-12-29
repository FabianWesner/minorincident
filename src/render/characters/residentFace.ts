import { Bone, type Group, Matrix4, Vector3 } from 'three';
import type { PreparedCivilian } from '../npc/prepareCivilianGeometry';
import { ease, pulse, tau } from './motion/pose';

// Keep the original joint order for all L1 sockets and contacts. Five
// extra children of the head share the same clip clock as the body.
// Offsets are measured from the skull in the model's standing bind pose.
export const features = [
  { name: 'groveSmile', x: 0.192, y: 0.039 },
  { name: 'groveVoice', x: 0.154, y: 0.039 },
  { name: 'groveChin', x: 0.199, y: 0.012 },
  { name: 'groveLids', x: 0.172, y: 0.135 },
  { name: 'groveBrows', x: 0.17, y: 0.2 },
] as const;

/** The source painting identifies these submeshes on all ten people.
 * Eye colour is already a reserved mask. */
export function featureOf(role: number) {
  return role === -27 ? 4 : role === 2 ? 3 : role <= -22 && role >= -25 ? -22 - role : -1;
}

/** The contact solver's own skeleton needs the face joints too, under the head. The Blender rigs already have them. */
export function addFaceJoints({ parts, binds }: PreparedCivilian['clip'], model: Group) {
  const head = model.getObjectByName('head')!,
    inverse = new Matrix4().fromArray(binds, parts.indexOf('head') * 16);
  const centre = new Vector3().setFromMatrixPosition(inverse.clone().invert());
  for (const { name, x, y } of features) {
    if (head.getObjectByName(name)) continue;
    const node = new Bone();
    node.name = name;
    node.position.copy(centre).add(new Vector3(x, y, 0)).applyMatrix4(inverse);
    head.add(node);
    node.updateWorldMatrix(true, false);
  }
}
export function facePalette(baked: PreparedCivilian, model: Group) {
  const { clip, geometry } = baked;
  addFaceJoints(clip, model);
  const skull = new Matrix4().fromArray(clip.binds!, clip.parts.indexOf('head') * 16).invert();
  const centre = new Vector3().setFromMatrixPosition(skull);
  const parts = [...clip.parts];
  const binds = new Float32Array((parts.length + features.length) * 16);
  binds.set(clip.binds!);
  for (const { name, x, y } of features) {
    const point = centre.clone().add(new Vector3(x, y, 0));
    skull
      .clone()
      .setPosition(point)
      .invert()
      .toArray(binds, parts.length * 16);
    parts.push(name);
  }
  const flags = geometry.getAttribute('_parts');
  for (let i = 0; i < flags.count; i++) {
    const role = flags.getZ(i) === 1 ? 2 : flags.getY(i);
    const feature = featureOf(role);
    if (feature < 0) continue;
    flags.setX(i, clip.parts.length + feature);
    // Keep the turning shader's existing reveal and tint rules.
    flags.setY(i, role === -24 ? -20 : 0);
  }
  geometry.userData.crowdBinds = Array.from(binds);
  return { parts, binds };
}

export function residentExpression(name: string, t: number) {
  const flinch = /^(hurt|stagger-|flung|knockdown|infection-stagger)/.test(name);
  const resting = /^(die|death-|infection-collapse)/.test(name);
  const panic = /^(civ-|npc-plead|npc-bang|npc-wave-in|npc-press)/.test(name);
  const breath = 0.5 - 0.5 * Math.cos(t * tau * 2);
  const recoil = pulse(0, 0.18, 0.66, t);
  const close = resting
    ? ease(0.06, 0.24, t)
    : flinch
      ? recoil
      : name === 'civ-grabbed'
        ? pulse(0.26, 0.46, 0.74, t)
        : name === 'infection-rise'
          ? 1 - ease(0.21, 0.47, t)
          : /idle|npc-sit|look-around/.test(name)
            ? pulse(0.627, 0.69, 0.767, t)
            : 0;
  let call = 0;
  if (panic) call = 0.44 + 0.42 * breath + 0.12 * recoil;
  else if (flinch) call = 0.88 * recoil;
  else if (name === 'infection-collapse') call = 0.68 * (1 - ease(0.26, 0.76, t));
  else if (name === 'npc-give' || name === 'npc-sign' || name === 'npc-gesture') call = 0.59 * pulse(0.28, 0.52, 0.77, t);
  const reveal = ease(0, 0.27, call);
  // Teeth part during the wind-up. The bite closes on the final beat of
  // the existing rescue window, with the head's turn and shoulder snap.
  const part =
    name === 'windup'
      ? ease(0.06, 0.89, t)
      : name === 'swing'
        ? (0.83 + 0.17 * breath) * (1 - ease(0.734, 0.93, t))
        : resting
          ? 0.18
          : flinch
            ? recoil
            : 0.21 + 0.36 * breath;
  return { reveal, call, part, close };
}

export function moveFeature(name: string, face: ReturnType<typeof residentExpression>, at: Vector3, size: Vector3) {
  if (name === 'groveSmile') at.x -= face.reveal * 0.036;
  if (name === 'groveVoice') {
    at.x += face.reveal * 0.039;
    size.y *= Math.max(0.035, face.call);
    size.z *= 1 - 0.22 * face.call;
  }
  if (name === 'groveChin') at.y += (0.55 - face.part) * 0.031;
  if (name === 'groveLids') size.y *= 1 - 0.918 * face.close;
}

const skullFrame = new Matrix4();
const localFeature = new Matrix4();

/** Resolve fear after body blending, including a follower still using a talking
 * or walking clip. These children share the head axes in the bind pose. */
export function panicFace(row: Float32Array, parts: readonly string[], seconds: number) {
  const gasp = Math.sin(seconds * tau * 1.7);
  skullFrame.fromArray(row, parts.indexOf('head') * 16);
  const first = parts.indexOf('groveSmile');
  for (const [index, feature] of features.entries()) {
    localFeature.identity().setPosition(feature.x, feature.y, 0);
    switch (feature.name) {
      case 'groveSmile':
        localFeature.makeScale(0.01, 0.01, 0.01).setPosition(0.12, feature.y, 0);
        break;
      case 'groveVoice':
        localFeature.makeScale(1, 1.04 + gasp * 0.14, 0.93).setPosition(0.198, 0.034, 0);
        break;
      case 'groveLids':
        localFeature.makeScale(1, 1.21, 1.02).setPosition(feature.x, feature.y, 0);
        break;
      case 'groveBrows':
        localFeature.setPosition(feature.x + 0.004, feature.y + 0.019 + 0.003 * gasp, 0);
        break;
    }
    localFeature.premultiply(skullFrame).toArray(row, (first + index) * 16);
  }
}
