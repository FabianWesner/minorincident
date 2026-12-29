import { palette } from '../../assets/palette';
import { Color, type Group, type SkinnedMesh, Vector3 } from 'three';

// The uniformed models use skinWarm for the face sculpt in their Blender sources.
// Averaging the full skinMask would bake shadows and trim into the face paint.
export const paintedComplexions: Readonly<Record<string, string>> = {
  'npc.firefighter-alive': palette.skinWarm,
  'npc.lab-tech-a': palette.skinWarm,
  'npc.lab-tech-b': palette.skinWarm,
  'npc.lab-guard': palette.skinWarm,
  'npc.dale.aftermath': '#e5ae81',
  'npc.rosa.aftermath': '#f69978',
  'npc.mr-okafor.aftermath': '#744a36',
  'npc.mia.aftermath': '#f7a789',
  'npc.sam.aftermath': '#f0b185',
  'npc.marcus.aftermath': '#f7b392',
};

/** Paint the fitted skin before converting it to the instanced or seated mesh.
 * Keep the fixed colour in the exposed skin mask so it can still turn. */
export function fitResident(mesh: SkinnedMesh, model: string) {
  const { _role, color, position } = mesh.geometry.attributes;
  const fixed = paintedComplexions[model] ? new Color(paintedComplexions[model]) : undefined;
  const head = mesh.skeleton.getBoneByName('head')!.getWorldPosition(new Vector3());
  let fitted = false;
  for (let i = 0; i < _role.count; i++) {
    const role = _role.getX(i);
    if (fixed && (role === -1 || role === -26)) {
      // The base sculpt has warm red light on the upper rings. Preserve this
      // relief, without applying the donor complexion to a second swatch.
      const light = role === -26 ? 1 : Math.min(1.12, Math.max(0.78, color.getX(i) / 0.91));
      color.setXYZ(i, fixed.r * light, fixed.g * light, fixed.b * light);
      _role.setX(i, -26);
    }
    if (role === -6) {
      // Wrap the outer rims around the cheeks and seat the bridge. The
      // temple ends stay tucked into the ears as the head bends forward.
      const x = position.getX(i) - head.x;
      const z = position.getZ(i) - head.z;
      const front = Math.max(0, Math.min(1, (x - 0.035) / 0.14));
      position.setXYZ(
        i,
        head.x + x - front * (0.019 + (0.013 * Math.abs(z)) / 0.15),
        position.getY(i) - 0.006,
        head.z + z * (0.94 + 0.04 * front),
      );
      fitted = true;
    }
  }
  if (fitted) mesh.geometry.computeVertexNormals();
}

/** Translate resident-only swatches on the private costume clone before
 * bakeInfected packs its triangle tags. Both living skin classes turn, the
 * spectacles stay solid, and the loose hair ornaments yield to headwear. */
export function fitTurnedResident(scene: Group, model: string) {
  const mesh = scene.getObjectByName('skin_body') as SkinnedMesh;
  fitResident(mesh, model);
  // The resident's facial controls live below the head. Turned bodies
  // have no dialogue tracks, so bind those weights to their parent.
  for (const bone of mesh.skeleton.bones) {
    if (bone.parent?.name === 'head') bone.userData.crowdJoint = 'head';
  }
  const roles = mesh.geometry.getAttribute('_role');
  for (let i = 0; i < roles.count; i++) {
    switch (roles.getX(i)) {
      case -26:
        roles.setX(i, -1);
        break;
      case -6:
        roles.setX(i, 0);
        break;
      case -21:
        roles.setX(i, -6);
        break;
    }
  }
}
