import { readFileSync, writeFileSync } from 'node:fs';
import { Box3, Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../src/render/assets/crowd';
import { framesPerClip } from '../../src/render/characters/crowdClipNames';
import { premultiplyRow, skinnedVertexMatrix } from '../../src/render/characters/skinnedCrowd';

/** Falls that keep some part of the body on the floor. The runtime blends `death-*` into a pose it lays out itself. */
const supported = /^(die|death-(back|side|crumple)|knockdown|get-up|crawl|infection-(stagger|collapse|rise))$/;
export const ease = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The sampler settles falls on the hidden donor body. Settle them on the drawn one.
 * With `strikes` an attack that drives a limb into the floor is lifted out of it too. */
export function settleFalls(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[], strikes = false): void {
  const P = clip.parts.length,
    rows = clip.matrices as Float32Array,
    pose = new Float32Array(P * 16),
    out = new Float32Array(16);
  const { position, _part_index: part, _vein: cover, _skin: skin } = geometry.attributes;
  const lowest = (frame: number) => {
    premultiplyRow(rows, pose, clip.binds!, frame * P * 16, P, 0);
    let low = Infinity;
    for (let i = 0; i < position.count; i++) {
      if (cover && cover.getX(i) >= 1024) continue;
      const m = skinnedVertexMatrix(clip, 0, part as never, skin as never, i, out, pose);
      low = Math.min(low, m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13]);
    }
    return low;
  };
  for (const [index, name] of names.entries()) {
    const flung = name === 'flung',
      strike = strikes && name.startsWith('strike.');
    if (!flung && !strike && !supported.test(name)) continue;
    const first = index * framesPerClip,
      gaps = Array.from({ length: framesPerClip }, (_, f) => lowest(first + f));
    for (let f = 0; f < framesPerClip; f++) {
      // A flung body leaves the floor. Give back only the height it would still have at rest.
      const t = f / (framesPerClip - 1),
        lift = flung ? Math.min(gaps[f], gaps[framesPerClip - 1] * ease(0.1, 0.75, t)) : strike ? Math.min(gaps[f], 0) : gaps[f];
      for (let p = 0; p < P; p++) if (clip.parts[p] !== 'root') rows[((first + f) * P + p) * 16 + 13] -= lift;
    }
  }
}

/** Box of each drawn shoe in its foot's bind frame, as `soleBounds` stores it. */
export function drawnSoles(clip: CrowdClip, geometry: BufferGeometry): number[][] {
  const { position, _part_index: index, _vein: cover } = geometry.attributes,
    p = new Vector3();
  return ['footL', 'footR'].map(name => {
    const part = clip.parts.indexOf(name),
      bind = new Matrix4().fromArray(clip.binds as unknown as number[], part * 16),
      box = new Box3();
    for (let i = 0; i < position.count; i++)
      if (index.getX(i) === part && !(cover && cover.getX(i) >= 1024))
        box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(bind));
    return [...box.min.toArray(), ...box.max.toArray()];
  });
}

/** Rewrite the root's `soleBounds` without touching the binary chunk. On a `biped` they are its shoes: the game grounds every step on them. */
export function declareSoles(path: string, soles: number[][], biped = false): void {
  const glb = readFileSync(path),
    length = glb.readUInt32LE(12),
    json = JSON.parse(glb.toString('utf8', 20, 20 + length));
  const root = json.nodes.find((node: { name: string }) => node.name === 'root');
  root.extras.soleBounds = soles;
  if (biped) root.extras.meshSoles = true;
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const out = Buffer.concat([glb.subarray(0, 20), text, glb.subarray(20 + length)]);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12);
  writeFileSync(path, out);
}
