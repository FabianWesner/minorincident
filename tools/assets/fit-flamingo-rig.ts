import { readdirSync } from 'node:fs';
import type { Document } from '@gltf-transform/core';
import { Matrix4, Vector3 } from 'three';
import { assetIO } from './io';

/**
 * Seat the shared flamingo skeleton inside the body from tools/blender/figures/flamingo.py: hinges at the drawn knees,
 * ankles, wing roots and wrists, the same on both sides.
 *
 *   npx tsx tools/assets/fit-flamingo-rig.ts
 */
const pivots: Record<string, [number, number, number]> = {
  neck: [0.235, 0.985, 0],
  head: [0.285, 1.44, 0],
};
const pairs: Record<string, [number, number, number]> = {
  arm: [0.03, 1.035, 0.15],
  wing: [0.03, 1.035, 0.15],
  foreArm: [-0.143, 1.06, 0.329],
  hand: [-0.315, 1.085, 0.508],
  leg: [-0.055, 0.862, 0.087],
  shin: [-0.065, 0.475, 0.087],
  foot: [-0.035, 0.08, 0.087],
};
for (const [name, [x, y, z]] of Object.entries(pairs)) {
  pivots[`${name}L`] = [x, y, -z];
  pivots[`${name}R`] = [x, y, z];
}
/** Front toes to hind toe around the ankle, as min and max corners. */
const sole = [-0.076, -0.08, -0.17, 0.234, 0, 0.17];

export function fitFlamingoRig(document: Document): void {
  const skin = document.getRoot().listSkins()[0],
    joints = skin.listJoints();
  // Parents precede their children in the skin's joint list.
  for (const joint of joints) {
    const pivot = pivots[joint.getName()];
    if (!pivot) continue;
    const parent = new Matrix4().fromArray(joint.getParentNode()!.getWorldMatrix()).invert();
    joint.setTranslation(new Vector3(...pivot).applyMatrix4(parent).toArray());
  }
  const binds = skin.getInverseBindMatrices()!;
  joints.forEach((joint, i) => binds.setElement(i, new Matrix4().fromArray(joint.getWorldMatrix()).invert().toArray()));
  const root = joints.find(joint => joint.getName() === 'root')!;
  const extras = { ...root.getExtras(), soleBounds: [sole, sole] };
  delete (extras as Record<string, unknown>).openWingRest;
  root.setExtras(extras);
}

if (process.argv[1]?.endsWith('fit-flamingo-rig.ts')) {
  const io = await assetIO(),
    delivered = 'public/assets/models/skinned/';
  const files = readdirSync(delivered)
    .filter(name => /^(amb|inf)\.flamingo\.lod\d(\.low)?\.glb$/.test(name))
    .map(name => delivered + name);
  for (const file of [...files, 'assets/amb.flamingo/model.skin.glb', 'assets/inf.flamingo/model.skin.glb']) {
    const document = await io.read(file);
    fitFlamingoRig(document);
    await io.write(file, document);
    console.log(file);
  }
}
