import type { MeshStandardMaterial, SkinnedMesh } from 'three/webgpu';
import { preparationPool } from './preparationPool';
import { patterns, type Patterns } from './cut';
import { read, remember } from '../filmpack/cache';
import type { Figure } from './figure';

export function cloth(f: Figure) {
  const { bones, boneInverses } = (f.meshes[0] as SkinnedMesh).skeleton;
  const meshes = f.meshes.map(m => {
    const original = (m.userData.original ?? m.material) as MeshStandardMaterial;
    const image = original.map?.image as { plain?: unknown } | undefined;
    const { index, attributes } = m.geometry;
    const data = Object.entries(attributes)
      .filter(([k]) => ['position', 'skinIndex', 'skinWeight', 'color', 'uv', '_surface', '_loose', '_rest'].includes(k))
      .map(([key, a]) => ({ key, array: a.array, size: a.itemSize }));
    return {
      name: m.name,
      visible: m.visible,
      color: original.color,
      material: original.name,
      plain: image?.plain,
      index: index!.array,
      data,
    };
  });
  return {
    bones: bones.map(b => ({ name: b.name, parent: bones.indexOf(b.parent as never) })),
    inverse: boneInverses.map(m => m.elements),
    meshes,
  };
}
export type Fabric = ReturnType<typeof cloth>;
export type SetOfCuts = Record<string, Patterns>;
const partition = preparationPool(() => new Worker(new URL('./patterns.worker.ts', import.meta.url), { type: 'module' }), 2);

// A cut stores its prepared index buffers and remapping rather than copies of
// the whole body. Wounds are dressed in the current light after retrieval.
export async function savedCuts(f: Figure, fly: boolean, limbs: string[], background: boolean, key?: string) {
  const found = key ? await read<SetOfCuts>(key) : undefined;
  if (found) return found;
  if (!background && !key) return;
  const worker = typeof Worker === 'undefined' ? undefined : await partition<SetOfCuts>({ input: cloth(f), fly, limbs });
  const made = worker ?? Object.fromEntries(limbs.map(l => [l, patterns(f, l, fly)]));
  if (!made || !key) return made;
  let bytes = 0;
  for (const p of Object.values(made)) {
    bytes += 16384;
    for (const [, part] of [...p.stay, ...p.away]) if (part) bytes += part[0].byteLength + part[2].byteLength + part[1].length * 80;
  }
  void remember(key, made, bytes);
  return made;
}
