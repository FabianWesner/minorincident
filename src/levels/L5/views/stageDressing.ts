import { BoxGeometry, Group, Mesh, type BufferGeometry, type Material } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DistrictLayout } from '../../../content/districts/types';
import type { PaletteToken } from '../../../data/palette';
import type { Materials } from '../../../render/Materials';
import type { DistrictArt } from '../../../render/districtArt';

/** D-FAIR stage dressing of the cellar (L4 ends at it, L5 plays in it) and the L5 metro stairwell, by the composition's
 * time-of-day preset (the fairground sandbox keeps L4's). */
export const fairStageArt: DistrictArt = {
  dressing(root, { world, district, materials, ownedMaterials }) {
    const preset = world.composition.timeOfDay;
    const dressing = { cellarYard: preset === 'clear-afternoon' || preset === 'sunset', metroStairwell: preset === 'sunset' };
    return fairhavenDressing(root, district.layout, dressing, materials, ownedMaterials);
  },
};

/** Small rendered details on the sealed cellar stage and Metro shaft. No support/collision changes. */
function fairhavenDressing(
  root: Group,
  layout: DistrictLayout,
  dressing: { readonly cellarYard: boolean; readonly metroStairwell: boolean },
  materials: Materials,
  ownedMaterials: Material[],
): BufferGeometry[] {
  if (!dressing.cellarYard && !dressing.metroStairwell) return [];
  const batches = new Map<string, { token: PaletteToken; uncut: boolean; pieces: BufferGeometry[] }>();
  const box = (token: PaletteToken, x: number, y: number, z: number, w: number, h: number, d: number, uncut = false) => {
    const geometry = new BoxGeometry(w, h, d);
    geometry.translate(x, y, z);
    const key = `${token}:${uncut}`;
    if (!batches.has(key)) batches.set(key, { token, uncut, pieces: [] });
    batches.get(key)!.pieces.push(geometry);
  };
  const cellar = layout.anchors['cellar-interior'];
  if (cellar && dressing.cellarYard) {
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
  }
  if (dressing.metroStairwell) {
    const metro = layout.placements.find(p => p.assetId === 'bld.metro-entrance');
    if (metro) {
      const [x, , z] = metro.position;
      // Cream glazed wall courses, a dark skirting and a teal service stripe give
      // the stairwell depth while all geometry stays within the existing walls.
      for (const side of [-1, 1]) {
        box('picketWhite', x + side * 0.957, 0.83, z, 0.025, 0.66, 4.15);
        box('tealDark', x + side * 0.938, 0.68, z, 0.018, 0.09, 4.15);
        box('uiDark', x + side * 0.938, 0.38, z, 0.018, 0.13, 4.15);
        for (let i = 0; i < 8; i++) box('khaki', x + side * 0.937, 0.94, z - 1.9 + i * 0.54, 0.02, 0.42, 0.018);
      }
      box('picketWhite', x, 0.85, z - 2.185, 1.9, 0.62, 0.025);
      box('tealDark', x, 0.68, z - 2.165, 1.9, 0.09, 0.018);
      const back = layout.colliders.find(c => c.id.startsWith('dressing:metro-back:'))?.aabb;
      if (back) {
        const [x0, , z0] = back.min,
          [x1, top, z1] = back.max;
        // The baked brick retaining mass was the bare red shaft in the ending.
        // Clad its exposed front and returns, with a continuous station stripe.
        box('khakiLight', (x0 + x1) / 2, top / 2, z1 + 0.018, x1 - x0, top, 0.035, true);
        box('tealDark', (x0 + x1) / 2, 0.72, z1 + 0.042, x1 - x0, 0.14, 0.025, true);
        for (let row = 0; row < 6; row++) {
          box('khaki', (x0 + x1) / 2, 0.2 + row * 0.5, z1 + 0.041, x1 - x0, 0.025, 0.018, true);
          for (let col = 0; col < 8; col++)
            box('khaki', x0 + 0.3 + col * 1.2 + (row % 2) * 0.45, 0.44 + row * 0.5, z1 + 0.041, 0.025, 0.45, 0.018, true);
        }
        for (const side of [x0 - 0.018, x1 + 0.018]) {
          box('khakiLight', side, top / 2, (z0 + z1) / 2, 0.035, top, z1 - z0, true);
          box('tealDark', side, 0.72, (z0 + z1) / 2, 0.04, 0.14, z1 - z0, true);
        }
      }
    }
  }
  const owned: BufferGeometry[] = [];
  for (const { token, uncut, pieces } of batches.values()) {
    const geometry = mergeGeometries(pieces);
    pieces.forEach(p => p.dispose());
    // The retaining mass is behind the queue; its cladding must remain opaque
    // when the foreground building is revealed, or the bare brick shows through.
    const material = uncut ? materials.world(token).frozenCopy().seeThrough(false) : materials.world(token).seeThrough();
    if (uncut) ownedMaterials.push(material);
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
}
