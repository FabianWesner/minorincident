import { readFileSync } from 'node:fs';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  Raycaster,
  Scene,
  Texture,
  Vector3,
  type BufferGeometry,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, test } from 'vitest';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import { compositions } from '../../../src/content/compositions';
import { staticBatch } from '../../../src/render/assets/staticBatch';
import { split } from '../../../src/render/DestructionView';
import type { LodBatch } from '../../../src/render/district/DistrictBuild';
import { FacadeView } from '../../../src/render/district/FacadeView';
import { SceneryView } from '../../../src/render/district/SceneryView';
import { InstancedGroup } from '../../../src/render/InstancedGroup';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import type { FacadeDamage, FacadeState } from '../../../src/sim/destruction/FacadeDamage';
import { levelIds, type LevelId } from '../../../src/sim/level/level';
import { preparePresetLayouts } from '../../../src/sim/level/prepareLevelLayouts';
import type { DistrictWorld } from '../../../src/sim/world/DistrictWorld';

test('a through-cut preserves the material slot, texture and UV on all six surviving sides', () => {
  const box = new BoxGeometry(4, 4, 4).translate(0, 2, 0);
  const materials = box.groups.map(() => new MeshBasicNodeMaterial({ map: new Texture() }));
  const { geometry } = split(box, [{ bounds: { min: [-0.8, 1.3, 1.5], max: [0.8, 2.7, 2.5] } }], true);
  const intact = new Mesh(box, materials),
    cut = new Mesh(geometry, materials);
  try {
    expect(geometry.index!.count).toBeGreaterThan(box.index!.count);
    for (let i = 0; i < 6; i++) {
      const normal = new Vector3().setComponent(Math.floor(i / 2), i % 2 ? -1 : 1);
      const ray = new Raycaster(new Vector3(1.2, 2, 0.2).addScaledVector(normal, 5), normal.negate());
      const a = ray.intersectObject(intact)[0],
        b = ray.intersectObject(cut)[0];
      expect(a.face!.materialIndex).toBe(i);
      expect(b.face!.materialIndex).toBe(i);
      expect(materials[b.face!.materialIndex].map).toBe(materials[i].map);
      expect(b.uv!.distanceTo(a.uv!)).toBeLessThan(1e-6);
    }
    expect(new Raycaster(new Vector3(0, 2, 5), new Vector3(0, 0, -1), 0, 4).intersectObject(cut)).toHaveLength(0);
  } finally {
    box.dispose();
    geometry.dispose();
    for (const material of materials) {
      material.map!.dispose();
      material.dispose();
    }
  }
});

// Check every original corner on the far half of the mesh, including coincident
// vertices with different swatches, normals, UVs and window/surface attributes.
function corners(geometry: BufferGeometry, names: string[]) {
  const attrs = names.map(n => geometry.getAttribute(n));
  const pos = geometry.getAttribute('position');
  const signatures = new Set<string>();
  for (let i = 0; i < (geometry.index?.count ?? pos.count); i++) {
    const j = geometry.index?.getX(i) ?? i;
    if (pos.getZ(j) > 0) continue;
    let key = '';
    for (const a of attrs) for (let k = 0; k < a.itemSize; k++) key += ' ' + a.getComponent(j, k);
    signatures.add(key);
  }
  return signatures;
}

const samples: Record<LevelId, string> = {
  L1: 'bld.mainstreet-brick',
  L2: 'bld.house-e',
  L3: 'bld.house-a',
  L4: 'bld.storefront-row',
  L5: 'bld.apartment-block-a',
  L6: 'prop.crates',
  L7: 'bld.cafe-corner',
  L8: 'bld.apartment-block-b',
  L9: 'veh.pickup-red',
  L10: 'bld.shed',
};

test.each([...levelIds])('%s production model keeps its original shader and untouched vertex attributes on a damage swap', async level => {
  const id = samples[level];
  const layouts = preparePresetLayouts(
    level,
    compositions[level].districts.map(({ id }) => JSON.parse(readFileSync('public/assets/layouts/' + id + '.layout.json', 'utf8'))),
  );
  expect(
    layouts.some(layout => layout.placements.some(p => p.assetId === id)),
    id,
  ).toBe(true);
  const asset = manifest.find(a => a.id === id)!;
  const variants: readonly string[] = asset.decayVariants ?? [];
  const path = variants.includes('w5') ? asset.glb!.replace('.glb', '.w5.glb') : asset.glb!;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(Uint8Array.from(readFileSync(path)).buffer, '');
  scene.userData.assetId = id;
  scene.updateMatrixWorld();
  const light = new Lighting(new Scene()),
    materials = new Materials(light);
  const model = staticBatch(scene, true, materials);
  const ref = new Object3D();
  ref.userData = { placementId: id, tint: '#d9c8f2', lightBase: 3 };
  const hero = new InstancedGroup(model, [ref]);
  const entry = { id, refs: [ref], origin: [0, 0], radius: 7, hero, bands: ['lod0'] } as unknown as LodBatch;
  const state: FacadeState = {
    id,
    role: 'facade',
    blasts: 0,
    revision: 1,
    collapsed: false,
    cuts: [{ kind: 'patch', at: [0, 0.7, 0.5], normal: [0, 0, 1], bounds: { min: [-0.5, 0.2, 0.01], max: [0.5, 1.2, 20] }, remaining: 0 }],
  };
  const damage = { revision: 1, states: new Map([[id, state]]) } as FacadeDamage;
  const view = new FacadeView({ nav: { min: [0, 0], cellSize: 1, width: 0, height: 0 } } as unknown as DistrictWorld);
  const marks = new SceneryView();
  try {
    view.sync(damage, [entry], new Set(), new Vector3(), marks);
    const replacement = view.children.find(c => c instanceof InstancedGroup)!;
    expect(replacement.contactSurfaces).toHaveLength(hero.contactSurfaces.length);
    let checked = 0;
    for (const [i, { mesh }] of hero.contactSurfaces.entries()) {
      const other = replacement.contactSurfaces[i].mesh;
      expect(other.material).toBe(mesh.material);
      expect(other.instanceColor!.array).toEqual(mesh.instanceColor!.array);
      const names = Object.keys(mesh.geometry.attributes).filter(n => !n.startsWith('_placement'));
      const intact = corners(mesh.geometry, names),
        damaged = corners(other.geometry, names);
      expect([...intact].filter(key => !damaged.has(key)).length, mesh.name).toBe(0);
      checked += intact.size;
    }
    expect(checked).toBeGreaterThan(0);
  } finally {
    view.dispose();
    marks.dispose();
    hero.dispose();
    for (const root of [model, scene])
      root.traverse(o => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      });
    materials.dispose();
    light.dispose();
  }
});

test('a chair shot while it is out of sight leaves pieces that can be drawn when it is back', () => {
  const box = new BoxGeometry(0.5, 0.9, 0.5).translate(0, 0.45, 0),
    surface = new MeshBasicNodeMaterial(),
    model = new Group().add(new Mesh(box, surface)),
    ref = new Object3D(),
    id = 'chair';
  ref.scale.setScalar(0);
  ref.userData = { placementId: id };
  const hero = new InstancedGroup(model, [ref]);
  const entry = { id: 'prop.folding-chair', refs: [ref], origin: [0, 0], radius: 1, hero, bands: ['lod0'] } as unknown as LodBatch;
  const state: FacadeState = {
    id,
    role: 'fixture',
    blasts: 0,
    revision: 1,
    collapsed: false,
    cuts: [{ kind: 'patch', at: [0, 0.8, 0.25], normal: [0, 0, 1], bounds: { min: [-0.3, 0.4, -0.5], max: [0.3, 1.2, 1] }, remaining: 0 }],
  };
  // It stands 10 cm below the slab around its foot.
  const world = { nav: { min: [0, 0], cellSize: 1, width: 0, height: 0 }, supportBelow: () => 0.1 } as unknown as DistrictWorld;
  const view = new FacadeView(world),
    marks = new SceneryView();
  try {
    view.sync({ revision: 1, states: new Map([[id, state]]) } as FacadeDamage, [entry], new Set(), new Vector3(), marks);
    const pieces = view.children.find(c => c instanceof Mesh) as Mesh;
    expect(pieces.geometry.getAttribute('position').count).toBeGreaterThan(0);
    expect([...pieces.geometry.getAttribute('position').array].every(Number.isFinite)).toBe(true);
  } finally {
    view.dispose();
    marks.dispose();
    hero.dispose();
    box.dispose();
    surface.dispose();
  }
});
