import type { CrowdClip } from './crowd';
import { BufferAttribute, type BufferGeometry } from 'three';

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
  for (let i = 0; i < skin.count; i++) {
    const w = skin.getW(i);
    const skull = parts.getX(i) === head && (ownHead || position.getY(i) >= collar);
    skin.setW(i, w - (Math.floor(w) & 16) + (skull ? 16 : 0));
  }
}
