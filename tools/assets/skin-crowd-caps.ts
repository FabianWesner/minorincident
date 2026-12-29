import type { Document } from '@gltf-transform/core';
import { joinPrimitives } from '@gltf-transform/functions';

/** Rest props need their own draw. Batch the dormant, identically shaded
 * skinned caps instead. _CAP survives vertex reordering until the crowd bake
 * folds it into the existing limb mask (same order as bakeInfected). */
export function batchRestCaps(doc: Document): void {
  const nodes = doc.getRoot().listNodes();
  if (!nodes.some(n => n.getExtras().restOnlyNodes)) return;
  const caps = ['head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR'].map(part =>
    nodes.find(n => n.getName() === 'stump_' + part),
  );
  const first = caps[0];
  if (!first?.getSkin() || caps.some(n => !n?.getMesh() || n.getSkin() !== first.getSkin())) return;
  const primitives = caps.map((node, i) => {
    // Packed LODs may share a mesh across multiple joints.
    const primitive = node!.getMesh()!.listPrimitives()[0].clone();
    const ids = new Uint16Array(primitive.getAttribute('POSITION')!.getCount()).fill(i);
    return primitive.setAttribute('_CAP', doc.createAccessor().setType('SCALAR').setArray(ids));
  });
  const joined = joinPrimitives(primitives);
  for (const primitive of primitives) primitive.dispose();
  for (const node of caps) {
    node!.getMesh()?.dispose();
    if (node !== first) node!.dispose();
  }
  first.setMesh(doc.createMesh('wound_caps').addPrimitive(joined));
}
