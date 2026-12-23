import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { assetIO } from './io';

/**
 * Seat a skeleton in the butcher's proportions, which these bodies are drawn in: a donor's joints at the figure's own
 * size, `stance` moving the legs sideways, `reach` lengthening the forearms. Their old joints were guessed from scans: the neighbour's wrists lay 8 cm behind
 * the elbows, the brute stood with one shoulder and one hip turned back. Run once, then rebake:
 * npx tsx tools/assets/fit-butcher-rig.ts inf.brute
 */
const fits: Record<string, { donor: string; share: number; stance: Record<string, number>; reach?: number }> = {
  'inf.bathrobe-neighbor': { donor: 'inf.bbq-dad', share: 1.439 / 1.745, stance: { leg: 1.05, shin: 1.06, foot: 1.09 } },
  'inf.brute': { donor: 'inf.butcher', share: 1.06, stance: {}, reach: 1.42 },
};
const id = process.argv[2] ?? '';
if (!fits[id]) throw Error('Usage: fit-butcher-rig.ts ' + Object.keys(fits).join('|'));
const { donor, share, stance, reach = 1 } = fits[id];
const paths = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8'));
const buffer = gunzipSync(readFileSync('public' + paths[donor + ':lod0:infected']));
const { clip } = decodeCivilianBake(new Uint8Array(buffer).buffer);
const pivots = new Map(
  clip.parts.map((name, i) => {
    const p = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, 16 * i).invert()).multiplyScalar(share);
    p.z *= stance[name.slice(0, -1)] ?? 1;
    return [name, p] as const;
  }),
);
// Longer forearms: the wrist moves out along its bone and takes what hangs on it along.
for (const side of ['L', 'R']) {
  const wrist = pivots.get('hand' + side)!,
    further = wrist.clone().sub(pivots.get('foreArm' + side)!).multiplyScalar(reach - 1);
  for (const name of ['hand', 'weaponSocket']) pivots.get(name + side)?.add(further);
}
const io = await assetIO();
for (const lod of ['lod0', 'lod0.low', 'lod1', 'lod1.low', 'lod2', 'lod2.low']) {
  const file = `public/assets/models/skinned/${id}.${lod}.glb`,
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
