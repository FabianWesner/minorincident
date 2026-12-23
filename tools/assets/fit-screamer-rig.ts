import { readdirSync } from 'node:fs';
import type { Document } from '@gltf-transform/core';
import { Matrix4, Vector3 } from 'three';
import { assetIO } from './io';

/**
 * One skeleton for the screamer at every distance, with her knees in the middle of her legs. The rig came from the old
 * nurse: her knees sat 7 cm over the ankle, so walking shins folded flat into the shoes, and the far tiers turned the
 * head round a joint 22 cm further ahead, which lifted it off the neck. All other joints of the near tier stay.
 *
 *   npx tsx tools/assets/fit-screamer-rig.ts
 *
 * Then figure-blueprint.mjs, build.ts skin.inf.screamer and bake-figure.ts.
 */
const knee = [0.022, 0.352, 0.236] as const;
const place = (document: Document) =>
  new Map(document.getRoot().listSkins()[0].listJoints().map(joint => [joint.getName(), new Vector3(...joint.getWorldMatrix().slice(12, 15))]));

const io = await assetIO(),
  delivered = 'public/assets/models/skinned/';
const pivots = place(await io.read(delivered + 'inf.screamer.lod0.glb'));
pivots.set('shinL', new Vector3(knee[0], knee[1], -knee[2]));
pivots.set('shinR', new Vector3(...knee));
const files = readdirSync(delivered)
  .filter(name => name.startsWith('inf.screamer.'))
  .map(name => delivered + name);
for (const file of [...files, 'assets/inf.screamer/model.skin.glb']) {
  const document = await io.read(file);
  const skin = document.getRoot().listSkins()[0],
    joints = skin.listJoints(),
    before = place(document),
    binds = skin.getInverseBindMatrices()!;
  // Parents precede their children in the skin's joint list.
  joints.forEach((joint, i) => {
    const pivot = pivots.get(joint.getName());
    if (!pivot) return;
    const parent = new Matrix4().fromArray(joint.getParentNode()!.getWorldMatrix()).invert();
    joint.setTranslation(pivot.clone().applyMatrix4(parent).toArray());
    // Joints rest unturned: the bind moves with its pivot, whatever scale the mesh is packed in.
    const shift = before.get(joint.getName())!.clone().sub(pivot);
    const bind = new Matrix4().makeTranslation(shift).multiply(new Matrix4().fromArray(binds.getElement(i, [])));
    binds.setElement(i, bind.toArray());
  });
  await io.write(file, document);
  console.log(file);
}
