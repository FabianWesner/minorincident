import { BufferAttribute, BufferGeometry, Uint16BufferAttribute, Uint32BufferAttribute } from 'three/webgpu';
import type { CrowdClip } from '../assets/crowd';
import { capBits, capNames } from '../assets/crowdParts';
import { refineCorpse } from './corpseDetail';
import { premultiplyRow, skinnedVertexMatrix } from './skinnedCrowd';

/** The source posed at one frame of its clip (hidden parts and, under headwear, hair removed), with skinned positions/normals. */
export function posedGeometry(
  source: BufferGeometry,
  clip: CrowdClip,
  frame: number,
  hiddenParts: readonly string[],
  hidesHair: boolean,
  fragment = false,
): BufferGeometry {
  const geometry = new BufferGeometry();
  const parts = source.getAttribute('_parts');
  const hidden = new Set(hiddenParts.map(name => clip.parts.indexOf(name)));
  // Only a body with a cut bit per joint carries these.
  const beyond = capNames.reduce((bits, name, i) => bits | (capBits[i] > 16 && hiddenParts.includes(name) ? capBits[i] : 0), 0);
  const head = clip.neckCut ? clip.parts.indexOf('head') : -1;
  const torso = clip.parts.indexOf('torso');
  const skin = source.getAttribute('_skin');
  const cutJoint = (i: number) => {
    const joint = parts.getX(i);
    return joint === head && !(Math.floor(skin.getW(i)) & 16) ? torso : joint;
  };
  const visible = (i: number) =>
    !(Math.floor(skin.getW(i)) & beyond) &&
    (fragment || parts.getZ(i) <= 1.5) &&
    (parts.getW(i) >= 1024
      ? hiddenParts.includes(capNames[parts.getW(i) - 1024]) && !hidden.has(cutJoint(i))
      : !hidden.has(cutJoint(i))) &&
    !(hidesHair && !source.userData.headwearMorph && (parts.getY(i) === -2 || (parts.getW(i) % 128 >= 4 && parts.getW(i) % 128 < 8)));
  const kept = keptVertices(source, parts, visible);
  const frameOffset = Math.floor(frame) * clip.parts.length * 16,
    skinMatrix = new Float32Array(16);
  // A frozen pose reuses each joint × inverse bind for every vertex.
  const skinPose = new Float32Array(clip.parts.length * 16);
  premultiplyRow(clip.matrices, skinPose, clip.binds!, frameOffset, clip.parts.length, 0);
  // GPU backends may pad normals to vec4; frozen surfaces retain xyz.
  const normals = source.getAttribute('normal'),
    normalData = new Float32Array(kept.length * 3);
  for (const name of ['position', 'color', '_parts', ...(source.hasAttribute('uv') ? ['uv'] : [])]) {
    const original = source.getAttribute(name),
      coveredScalp = name === 'position' && hidesHair && source.userData.headwearMorph ? source.getAttribute('_gripPosition') : undefined;
    const size = name === 'position' ? 3 : original.itemSize;
    const data = new Float32Array(kept.length * size);
    for (let output = 0; output < kept.length; output++) {
      const i = kept[output];
      if (name === 'position') {
        // Blend the premultiplied joint matrices of this vertex.
        const matrices = skinnedVertexMatrix(clip, frameOffset, parts, skin, i, skinMatrix, skinPose);
        const sample = coveredScalp && parts.getX(i) === clip.parts.indexOf('head') ? coveredScalp : original;
        const m = 0,
          x = sample.getX(i),
          y = sample.getY(i),
          z = sample.getZ(i);
        let nx = matrices[m] * x + matrices[m + 4] * y + matrices[m + 8] * z;
        let ny = matrices[m + 1] * x + matrices[m + 5] * y + matrices[m + 9] * z;
        let nz = matrices[m + 2] * x + matrices[m + 6] * y + matrices[m + 10] * z;
        nx += matrices[m + 12];
        ny += matrices[m + 13];
        nz += matrices[m + 14];
        let scale = 1 / (matrices[m + 3] * x + matrices[m + 7] * y + matrices[m + 11] * z + matrices[m + 15]);
        data[output * 3] = nx * scale;
        data[output * 3 + 1] = ny * scale;
        data[output * 3 + 2] = nz * scale;
        // The normal uses the same weighted skin matrix as the position.
        // Reuse it instead of blending all four joints again per vertex.
        const ax = normals.getX(i),
          ay = normals.getY(i),
          az = normals.getZ(i);
        nx = matrices[m] * ax + matrices[m + 4] * ay + matrices[m + 8] * az;
        ny = matrices[m + 1] * ax + matrices[m + 5] * ay + matrices[m + 9] * az;
        nz = matrices[m + 2] * ax + matrices[m + 6] * ay + matrices[m + 10] * az;
        scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        normalData[output * 3] = nx * scale;
        normalData[output * 3 + 1] = ny * scale;
        normalData[output * 3 + 2] = nz * scale;
      } else for (let c = 0; c < size; c++) data[output * size + c] = original.getComponent(i, c);
    }
    geometry.setAttribute(name, new BufferAttribute(data, size));
    if (name === 'position') geometry.setAttribute('normal', new BufferAttribute(normalData, 3));
  }
  // The shared crowd geometry is indexed: keep triangles whose vertices all survive, renumbered.
  const index = source.getIndex();
  if (index) {
    const renumber = new Int32Array(parts.count).fill(-1),
      triangles: number[] = [];
    for (let i = 0; i < kept.length; i++) renumber[kept[i]] = i;
    for (let i = 0; i < index.count; i += 3) {
      const a = renumber[index.getX(i)],
        b = renumber[index.getX(i + 1)],
        c = renumber[index.getX(i + 2)];
      if (a >= 0 && b >= 0 && c >= 0) triangles.push(a, b, c);
    }
    geometry.setIndex(kept.length > 65535 ? new Uint32BufferAttribute(triangles, 1) : new Uint16BufferAttribute(triangles, 1));
  }
  if (!fragment && (source.userData.portraitAtlas || source.userData.crowdLod === 'lod1')) refineCorpse(geometry, clip.parts);
  return geometry;
}
/** Colour tags may differ at vertices of one triangle. Keep whole triangles in triangle soup; indexed geometry is filtered
 * through its index (posedGeometry). */
function keptVertices(
  source: BufferGeometry,
  parts: ReturnType<BufferGeometry['getAttribute']>,
  visible: (i: number) => boolean,
): number[] {
  const kept: number[] = [];
  if (source.index) {
    for (let i = 0; i < parts.count; i++) if (visible(i)) kept.push(i);
  } else for (let i = 0; i + 2 < parts.count; i += 3) if (visible(i) && visible(i + 1) && visible(i + 2)) kept.push(i, i + 1, i + 2);
  return kept;
}
