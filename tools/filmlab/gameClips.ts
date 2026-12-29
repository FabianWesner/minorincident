// The game's own clips on a figure with the game's joint names.
import { Group, Object3D } from 'three/webgpu';
import { authoredClips, retargetClip, skinClips } from '../../src/render/characters/clips';
import type { Figure } from './figure';
export function gameClip(f: Figure, name: string) {
  if (!authoredClips.has(name) && !skinClips.has(name)) throw Error(`No clip ${name}. Known: ${[...authoredClips.keys()].join(' ')}`);
  const target = (f.model.getObjectByName('root') ?? f.model) as Group | Object3D;
  return { clip: retargetClip(target, name, false, skinClips), target };
}
