import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { assetIO } from './io';

/**
 * Seat the bathrobe neighbour's skeleton in the butcher's proportions, which his body is drawn in: the barbecue dad's
 * joints at the neighbour's own height, the feet a little further apart. His old joints were guessed from a scan, with
 * the wrists 8 cm behind the elbows. Run once, then rebake: npx tsx tools/assets/fit-bathrobe-rig.ts
 */
const share = 1.439 / 1.745,
  stance: Record<string, number> = { leg: 1.05, shin: 1.06, foot: 1.09 };
const paths = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8'));
const buffer = gunzipSync(readFileSync('public' + paths['inf.bbq-dad:lod0:infected']));
const { clip } = decodeCivilianBake(new Uint8Array(buffer).buffer);
const pivots = new Map(
  clip.parts.map((name, i) => {
    const p = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, 16 * i).invert()).multiplyScalar(share);
    p.z *= stance[name.slice(0, -1)] ?? 1;
    return [name, p] as const;
  }),
);
const io = await assetIO();
for (const lod of ['lod0', 'lod0.low', 'lod1', 'lod1.low', 'lod2', 'lod2.low']) {
  const file = `public/assets/models/skinned/inf.bathrobe-neighbor.${lod}.glb`,
    document = await io.read(file),
    skin = document.getRoot().listSkins()[0],
    joints = skin.listJoints();
  // Parents first.
  const depth = (node: (typeof joints)[number]) => {
    let n = 0;
    for (let up = node.getParentNode(); up; up = up.getParentNode()) n++;
    return n;
  };
  for (const joint of [...joints].sort((a, b) => depth(a) - depth(b))) {
    const pivot = pivots.get(joint.getName());
    if (!pivot || joint.getName() === 'root') continue;
    const parent = new Matrix4().fromArray(joint.getParentNode()!.getWorldMatrix()).invert();
    joint.setTranslation(pivot.clone().applyMatrix4(parent).toArray());
  }
  const binds = skin.getInverseBindMatrices()!;
  joints.forEach((joint, i) => binds.setElement(i, new Matrix4().fromArray(joint.getWorldMatrix()).invert().toArray()));
  await io.write(file, document);
  console.log(file, joints.length);
}
