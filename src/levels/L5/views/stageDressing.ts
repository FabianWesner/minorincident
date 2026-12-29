import { BoxGeometry, Group, Mesh, type BufferGeometry } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PaletteToken } from '../../../data/palette';
import type { DistrictArt, DistrictArtBuild } from '../../../render/districtArt';
import { levelFivePresentation } from '../presentation';

// The entrance has its own tiled returns and well. Do not draw the
// district's generic brick party walls through the moving shutter.
export function afterSiege({ world, district }: DistrictArtBuild) {
  if (world.level?.presentation !== levelFivePresentation) return undefined;
  const { colliders } = district.layout;
  const back = colliders.find(c => c.id.startsWith('dressing:metro-back:'));
  if (!back) return colliders;
  const { min, max } = back.aabb;
  return colliders.filter(c => {
    if (c === back) return false;
    const { min: a, max: b } = c.aabb;
    return !(c.id.startsWith('dressing:party-wall:') && b[0] > min[0] && a[0] < max[0] && a[2] < max[2] && b[2] > max[2]);
  });
}

/** Isolated cellar stage, only visible in the afternoon district preview. */
export const fairStageArt: DistrictArt = {
  dressing(root: Group, { world, district, materials }) {
    const cellar = district.layout.anchors['cellar-interior'];
    if (!cellar || world.composition.timeOfDay !== 'clear-afternoon') return [];
    const batches = new Map<PaletteToken, BoxGeometry[]>();
    const box = (token: PaletteToken, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const geometry = new BoxGeometry(w, h, d);
      geometry.translate(x, y, z);
      if (!batches.has(token)) batches.set(token, []);
      batches.get(token)!.push(geometry);
    };
    const [x, , z] = cellar.position;
    // A continuous paved service yard carries the cutaway slab into the surrounding
    // ground. Its low retaining edge and loose masonry break the former bare seam.
    box('sidewalk', x, 0.015, z, 13.4, 0.06, 15.2);
    for (const side of [-1, 1]) {
      box('khaki', x + side * 6.65, 0.26, z, 0.32, 0.52, 15.4);
      box('khakiLight', x + side * 6.65, 0.55, z, 0.44, 0.08, 15.4);
      box('khaki', x, 0.26, z + side * 7.55, 13.4, 0.52, 0.32);
      box('khakiLight', x, 0.55, z + side * 7.55, 13.6, 0.08, 0.44);
    }
    // Coarse joints stay visible on low tier without adding a new material graph.
    for (let i = -6; i <= 6; i++) box('khaki', x + i, 0.05, z, 0.025, 0.015, 15.0);
    for (let i = -7; i <= 7; i++) box('khaki', x, 0.05, z + i, 13.1, 0.015, 0.025);
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? -1 : 1,
        offset = (i % 8) * 1.75 - 6.2;
      box(
        i % 3 ? 'khaki' : 'khakiLight',
        x + side * (5.8 - (i % 3) * 0.24),
        0.12 + (i % 3) * 0.045,
        z + offset,
        0.38 + (i % 3) * 0.12,
        0.24 + (i % 3) * 0.09,
        0.34 + (i % 4) * 0.1,
      );
    }
    const owned: BufferGeometry[] = [];
    for (const [token, pieces] of batches) {
      const geometry = mergeGeometries(pieces);
      pieces.forEach(p => p.dispose());
      const material = materials.world(token).seeThrough();
      const mesh = new Mesh(geometry, material);
      mesh.name = `fairhaven-dressing-${token}`;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
      owned.push(geometry);
    }
    return owned;
  },
};
