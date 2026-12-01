/** Level 1 district art for D-GROVE (drawn by src/render/district/DistrictBuild.ts). */
import { Mesh } from 'three/webgpu';
import type { DistrictArt } from '../../../render/districtArt';

/** The Grove back alleys were baked in the near-black UI token and read as a hole in the ground next to the fences
 * (shadowed they went pure black): draw that ground like asphalt; the baked GLB stays unchanged. */
export const groveArt: DistrictArt = {
  bakedLayout(scene, { materials }) {
    const alley = materials.world('asphalt').seeThrough();
    scene.traverse(o => {
      if (o instanceof Mesh && typeof o.userData.assetId !== 'string' && (o.material as { token?: string }).token === 'uiDark')
        o.material = alley;
    });
    return [];
  },
};
