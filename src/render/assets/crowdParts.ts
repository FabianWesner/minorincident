import type { CrowdClip } from './crowd';
import { BufferAttribute, Vector3, type BufferGeometry } from 'three';

const humanLimbs = [
  ['armL', 'foreArmL', 'handL'],
  ['armR', 'foreArmR', 'handR'],
  ['legL', 'shinL', 'footL'],
  ['legR', 'shinR', 'footR'],
  ['head'],
];
const animalLimbs = [
  [...humanLimbs[0], 'legFL', 'pawFL'],
  [...humanLimbs[1], 'legFR', 'pawFR'],
  [...humanLimbs[2], 'legBL', 'pawBL'],
  [...humanLimbs[3], 'legBR', 'pawBR'],
  ['head', 'neck', 'jaw'],
];
/** Five gore bits: left/right forelimb, left/right hindlimb, head. Animal aliases retain their physical chains. */
export function crowdLimbParts(animal: boolean): readonly (readonly string[])[] {
  return animal ? animalLimbs : humanLimbs;
}

/** Stump caps in the order of their codes in `_parts.w` (1024 upwards), and the cut bit that shows each. */
export const capNames = ['head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR', 'shinL', 'shinR', 'handL', 'handR'];
export const capBits = [16, 1, 2, 32, 64, 4, 8, 128, 256, 512, 1024];
/** From here on a second cap for each limb, in its own colours, whose bit (2 ** code) hides nothing of the body:
 * the raw end of a limb that folds away (`stumpCaps: 'folded'`). */
export const ownCap = capNames.length;
capNames.push(...capNames.slice(1), 'head');
for (let code = ownCap; code < capNames.length; code++) capBits.push(2 ** code);

/** Roles from here down name a cap drawn as part of the body's own mesh: this minus its code. The living never show it. */
const capRole = -100;
export const roleCap = (role: number) => (role <= capRole ? 1024 + capRole - role : 0);

/** Give every forearm, hand and shin a cut bit of its own (`stumpCaps: 'joints'`). The figure's own caps say where: what
 * lies beyond a cap's base on the same limb goes with it. The body is drawn in separate shells on both sides of a cut. */
export function markJointCuts(geometry: BufferGeometry, clip: CrowdClip): void {
  const parts = geometry.getAttribute('_parts'),
    skin = geometry.getAttribute('_skin'),
    position = geometry.getAttribute('position'),
    index = geometry.index!;
  const at = (i: number) => new Vector3().fromBufferAttribute(position, i);
  for (let cap = 3; cap < capNames.length; cap++) {
    const name = capNames[cap];
    if (name.startsWith('leg')) continue;
    const ring: Vector3[] = [],
      axis = new Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map(k => index.getX(i + k));
      if (parts.getW(corners[0]) !== 1024 + cap) continue;
      const [a, b, c] = corners.map(at);
      ring.push(a, b, c);
      axis.add(b.clone().sub(a).cross(c.clone().sub(a)));
    }
    if (!ring.length) continue;
    axis.normalize();
    const base = ring.reduce((low, p) => (p.dot(axis) < low.dot(axis) ? p : low)),
      middle = ring.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(ring.length);
    const radius = Math.max(...ring.map(p => p.distanceTo(middle)));
    const side = name.slice(-1),
      hand = name.startsWith('hand');
    const chain = (hand ? ['foreArm', 'hand'] : name.startsWith('shin') ? ['leg', 'shin', 'foot'] : ['arm', 'foreArm', 'hand']).map(n =>
      clip.parts.indexOf(n + side),
    );
    // Both shells share the places on the cut itself: there the rest of the triangle tells which one it is.
    const height = (i: number) => at(i).sub(base).dot(axis),
      outer = new Set<number>();
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map(k => index.getX(i + k));
      if (corners.some(c => height(c) > 0.002)) corners.forEach(c => outer.add(c));
    }
    for (let i = 0; i < parts.count; i++) {
      if (!chain.includes(parts.getX(i)) || parts.getW(i) === 1024 + cap) continue;
      const beyond = height(i);
      // On most rigs the forearm joint moves nothing but the hand. A figure that names its wrist has a forearm there.
      if ((!hand || (clip.wristCut && parts.getX(i) === chain[0])) && (beyond < -0.002 || !outer.has(i))) continue;
      // A rolled sleeve hangs over the cut and stays, unless its figure has a forearm that carries the roll.
      const own = !!clip.wristCut && parts.getX(i) === chain[1];
      const aside = at(i).sub(middle).addScaledVector(axis, -at(i).sub(middle).dot(axis)).length();
      if (name.startsWith('foreArm') && !own && beyond < 0.035 && aside > radius * 1.12) continue;
      if (Math.floor(skin.getW(i)) & capBits[cap]) continue;
      skin.setW(i, skin.getW(i) + capBits[cap]);
    }
  }
}

/** Pack scalar part flags into one location so production crowds fit WebGL2's
 * 16-attribute minimum even with instancing, shaded normals and clip fades. */
export function packCrowdParts(geometry: BufferGeometry): void {
  const names = ['_part_index', '_shirt', '_emissive', '_vein'],
    count = geometry.getAttribute('position').count;
  const values = new Float32Array(count * 4);
  names.forEach((name, channel) => {
    const source = geometry.getAttribute(name);
    if (source) for (let i = 0; i < count; i++) values[i * 4 + channel] = source.getX(i);
    geometry.deleteAttribute(name);
  });
  geometry.setAttribute('_parts', new BufferAttribute(values, 4));
}

/**
 * The fitted Alpha skin binds its jacket and shoulder hump to the head joint.
 * Keep those weights for animation, but move the head cut bit to the actual
 * neckline. Frozen bodies and loose pieces read the same bit as the shader.
 * A skin whose head joint carries nothing but the head (`ownHead`) goes as a whole, long hair included.
 * 'stump' also takes the place of the cut from the authored cap.
 */
export function fitAlphaNeck(geometry: BufferGeometry, clip: CrowdClip, scale: number, ownHead: boolean | 'stump' = false): void {
  const head = clip.parts.indexOf('head');
  if (head < 0 || !clip.binds) return;
  const skin = geometry.getAttribute('_skin'),
    parts = geometry.getAttribute('_parts'),
    position = geometry.getAttribute('position');
  // The emissive eyes survive every LOD, even on hooded and helmeted looks.
  // The head pivot itself sits down between the shoulders on these rigs.
  let x = 0,
    y = 0,
    eyes = 0;
  for (let i = 0; i < parts.count; i++) {
    if (parts.getX(i) !== head || parts.getZ(i) <= 1.5) continue;
    x += position.getX(i);
    y += position.getY(i);
    eyes++;
  }
  if (!eyes) return;
  const collar = y / eyes - 0.16;
  clip.neckCut = { x: x / eyes - 0.19 + clip.binds[head * 16 + 12], y: collar + clip.binds[head * 16 + 13], scale };
  if (ownHead === 'stump') {
    // The authored cap sits where the neck is severed: far below the eyes of a big head.
    let caps = 0,
      capX = 0,
      capY = 0;
    for (let i = 0; i < parts.count; i++) {
      if (parts.getW(i) !== 1024) continue;
      capX += position.getX(i);
      capY += position.getY(i);
      caps++;
    }
    if (caps) Object.assign(clip.neckCut, { x: capX / caps + clip.binds[head * 16 + 12], y: capY / caps + clip.binds[head * 16 + 13] });
  }
  // A broad collar reaches up beside the jaw: whatever is wider there than the crown above the eyes stays on the shoulders.
  let crown = 0;
  for (let i = 0; i < parts.count; i++)
    if (parts.getX(i) === head && parts.getW(i) < 1024 && position.getY(i) >= y / eyes) crown = Math.max(crown, Math.abs(position.getZ(i)));
  for (let i = 0; i < skin.count; i++) {
    const w = skin.getW(i);
    const skull = parts.getX(i) === head && (ownHead || (position.getY(i) >= collar && Math.abs(position.getZ(i)) <= crown));
    skin.setW(i, w - (Math.floor(w) & 16) + (skull ? 16 : 0));
  }
}
