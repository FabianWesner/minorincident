/** Level 1 district art for D-GROVE (drawn by src/render/district/DistrictBuild.ts). */
import { roadPaint, wateredRoad } from './roadPaint';
import { Mesh } from 'three/webgpu';
import type { DistrictArt } from '../../../render/districtArt';

/** The Grove back alleys were baked in the near-black UI token and read as a hole in the ground next to the fences
 * (shadowed they went pure black): draw that ground like asphalt; the baked GLB stays unchanged. */
const avenue = ['Maple Ave', 'Juniper W', 'Juniper E', 'Larch St'];
const street = ['Main Row', 'Pine St', 'Elm St'];
export const groveArt: DistrictArt = {
  groundCover: [
    [57, 64.08, -12.98, -5.08, 23],
    [67.92, 75.14, -12.98, -5.08, 23],
    [-70.11, -63.17, 35.22, 48.16, 29],
  ],
  streetNames(x, z) {
    // All twelve posts stand on the south-east corner of the intersection.
    const column = x < -43 ? 0 : x < -4 ? 1 : x < 35 ? 2 : 3;
    const row = z < -12 ? 0 : z < 17 ? 1 : 2;
    return [street[row], avenue[column]];
  },
  bakedLayout(scene, { materials, ownedMaterials }) {
    const alley = materials.world('asphalt').seeThrough();
    scene.traverse(o => {
      if (!(o instanceof Mesh)) return;
      const key = o.name.startsWith('pal_') ? o.name : o.parent?.name;
      if (key === 'pal_asphalt') {
        o.material = wateredRoad(materials);
        ownedMaterials.push(o.material);
      }
      if (key === 'pal_picketWhite') {
        o.material = roadPaint(materials);
        ownedMaterials.push(o.material);
      }
      if (typeof o.userData.assetId !== 'string' && (o.material as { token?: string }).token === 'uiDark') o.material = alley;
    });
    return [];
  },
};
