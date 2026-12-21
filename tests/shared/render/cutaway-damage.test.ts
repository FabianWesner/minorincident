import { BoxGeometry, Group, Mesh, NodeMaterial, Object3D, Scene, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { destructionParts } from '../../../src/content/assets/destructionModel';
import { DestructionView } from '../../../src/render/DestructionView';
import { CutawayWalls } from '../../../src/render/district/CutawayWalls';
import type { LodBatch } from '../../../src/render/district/DistrictBuild';
import { FacadeView } from '../../../src/render/district/FacadeView';
import { SceneryView } from '../../../src/render/district/SceneryView';
import { InstancedGroup } from '../../../src/render/InstancedGroup';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import type { Destruction, DestructionObject } from '../../../src/sim/destruction/Destruction';
import type { FacadeDamage, FacadeState } from '../../../src/sim/destruction/FacadeDamage';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { DistrictWorld } from '../../../src/sim/world/DistrictWorld';

const assetId = 'bld.house-a',
  id = 'district/house';
function house() {
  const light = new Lighting(new Scene()),
    materials = new Materials(light);
  const surface = materials.world('sidewalk').seeThrough();
  surface.userData.batchFeatures = 'surface';
  const geometry = new BoxGeometry(6, 4, 6).translate(0, 2, 0);
  const model = new Group().add(new Mesh(geometry, surface));
  const ref = new Object3D();
  ref.userData = { placementId: id, occluder: true, wholeOccluder: true, wholeFade: 1 };
  return {
    model,
    ref,
    dispose() {
      geometry.dispose();
      materials.dispose();
      light.dispose();
    },
  };
}

function checkCut(group: Group, mode: number) {
  let shells = 0,
    extras = 0;
  group.traverse(node => {
    if (!(node instanceof Mesh)) return;
    if (!(node.material instanceof NodeMaterial)) throw Error('Missing cutaway material');
    if (node.parent instanceof InstancedGroup) {
      shells++;
      expect(node.material.userData.seeThrough).toBe('placement');
    } else {
      extras++;
      expect(node.material.maskNode).toBeTruthy();
    }
    expect(node.material.maskShadowNode).toBeTruthy();
    const attr = node.geometry.getAttribute('_occluder');
    expect(attr.count).toBeGreaterThan(0);
    for (const i of [0, attr.count - 1]) expect(attr.getX(i)).toBeCloseTo(mode);
  });
  expect(shells).toBeGreaterThan(0);
  expect(extras).toBeGreaterThan(0);
}

test('wall, recessed chips and collapsed shell follow a stationary placement through both ends of a fade', async () => {
  const { model, ref, dispose } = house();
  const district = {
    nav: { min: [0, 0], cellSize: 1, width: 0, height: 0 },
    composition: { timeOfDay: 'morning' },
    pavingHeight: () => 0,
    districts: [
      {
        id: 'district',
        origin: [0, 0],
        decay: {
          placements: [{ id: 'house', assetId, position: [0, 0, 0] }],
          colliders: [{ id: 'house/geometry-0', aabb: { min: [-3, 0, -3], max: [3, 4, 3] } }],
        },
      },
    ],
  } as unknown as DistrictWorld;
  const view = new FacadeView(district),
    outline = new CutawayWalls(district),
    marks = new SceneryView();
  const state: FacadeState = {
    id,
    role: 'facade',
    blasts: 0,
    collapsed: false,
    revision: 1,
    cuts: [{ kind: 'patch', at: [0, 1.3, 3], normal: [0, 0, 1], bounds: { min: [-0.45, 0.9, 2.4], max: [0.45, 1.7, 3.4] }, remaining: 0 }],
  };
  const damage = { revision: 1, states: new Map([[id, state]]) } as FacadeDamage;
  const world = {
    entities: { get: () => ({ transform: { y: 0.7 } }) },
    systems: { combat: { scenery: { damage } } },
  } as unknown as SimWorld;
  const hero = new InstancedGroup(model, [ref]);
  const entry = { id: assetId, refs: [ref], origin: [0, 0], radius: 5, hero, bands: ['lod0'] } as unknown as LodBatch;
  const sync = () => view.sync(damage, [entry], new Set(), new Vector3(), marks);
  try {
    sync();
    await Promise.resolve();
    sync();
    expect(ref.userData.destructed).toBe(true);
    outline.update(world, new Set([ref]), new Set(), true);
    expect(outline.visible).toBe(true);
    view.updateCutaway();
    checkCut(view, 3);
    const detail = view.children.find(child => child instanceof Mesh);
    expect(detail).toBeDefined();
    detail!.geometry.computeBoundingBox();
    expect(detail!.geometry.boundingBox!.max.y).toBeLessThan(0.5);
    ref.userData.wholeFade = 0.25;
    view.updateCutaway();
    checkCut(view, 3.75);
    ref.userData.occluder = false;
    view.updateCutaway();
    checkCut(view, 0);
    const viewer = new Vector3(0, 1, 4);
    for (const x of [0, 2]) {
      marks.stamp(
        { id, owner: ref, point: new Vector3(x, 1.3, 3), normal: new Vector3(0, 0, 1), finish: 'wood' },
        'weapon.shotgun',
        0,
        viewer,
        viewer,
      );
    }
    state.cuts[0].kind = 'breach';
    state.revision++;
    damage.revision++;
    sync();
    view.updateCutaway();
    checkCut(view, 0);
    expect(marks.stamps.filter(s => s.owner === ref).map(s => s.point.x)).toEqual([2]);
    state.collapsed = true;
    state.revision++;
    damage.revision++;
    sync();
    Object.assign(ref.userData, { occluder: true, wholeFade: 1 });
    view.updateCutaway();
    checkCut(view, 3);
    expect(view.collapseCount).toBe(1);
  } finally {
    view.dispose();
    hero.dispose();
    marks.dispose();
    outline.dispose();
    dispose();
  }
});

test('extracted part, wreck and hit circles keep their placement cut after extraction and when the cut changes', () => {
  const { model, ref, dispose } = house();
  ref.userData.tint = '#c36c24';
  const intact = new InstancedGroup(model, [ref]);
  const view = new DestructionView();
  const parts = destructionParts({ assetId, destruction: { class: 'timber' } });
  const obj = {
    id,
    placement: { assetId, scale: [1, 1, 1] },
    present: true,
    parts,
    state: { revision: 1, hp: parts.map(p => p.hp), marks: [{ part: 0, kind: 'hole', at: [1, 1, 1], normal: [0, 0, 1] }] },
  } as DestructionObject;
  const destruction = { objects: [obj], pose: () => ({ p: [3, 0, 7], q: [0, 0, 0, 1] }) } as unknown as Destruction;
  try {
    view.extract(obj, intact, model);
    view.bind(id, ref);
    view.update(destruction);
    const extracted = view.children[0].children.find(child => child instanceof InstancedGroup)!;
    const before = intact.contactSurfaces[0].mesh;
    const after = extracted.contactSurfaces[0].mesh;
    expect(after.material).toBe(before.material);
    expect(after.instanceColor!.array).toEqual(before.instanceColor!.array);
    for (const [wholeOccluder, lensOccluder, expected] of [
      [true, false, 3],
      [false, false, 1],
      [false, true, 2],
    ] as const) {
      Object.assign(ref.userData, { wholeOccluder, lensOccluder });
      view.updateCutaway();
      checkCut(view, expected);
    }
    ref.userData.occluder = false;
    view.updateCutaway();
    checkCut(view, 0);
  } finally {
    view.dispose();
    intact.dispose();
    dispose();
  }
});

test('a shared mark draw fades only the struck placement, including when there are no new impacts', () => {
  const scene = new Group(),
    view = new SceneryView(),
    owner = new Object3D(),
    viewer = new Vector3(0, 1, 1);
  const hit = { point: new Vector3(0, 1, 0), normal: new Vector3(0, 0, 1), finish: 'brick' as const };
  const world = { entities: { restoreEpoch: 0 }, systems: {} } as unknown as SimWorld;
  try {
    view.update(scene, world, viewer, null);
    for (const ref of [owner, undefined]) view.stamp({ ...hit, owner: ref }, 'weapon.shotgun', 0, viewer, viewer);
    const attr = view.geometry.getAttribute('_occluder');
    expect(view.material.maskNode).toBeTruthy();
    Object.assign(owner.userData, { occluder: true, wholeOccluder: true, wholeFade: 0.5 });
    view.update(scene, world, viewer, null);
    expect(attr.getX(0)).toBe(3.5);
    expect(attr.getX(view.geometry.drawRange.count - 1)).toBe(0);
    owner.userData.occluder = false;
    view.update(scene, world, viewer, null);
    expect(attr.getX(0)).toBe(0);
  } finally {
    view.dispose();
  }
});

test('the foundation follows surviving part colliders and a restore with the same revision', () => {
  const ref = new Object3D();
  ref.userData = { placementId: id, occluder: true, destructed: true };
  const parts = destructionParts({ assetId, destruction: { class: 'timber' } });
  const object = {
    id,
    parts,
    present: true,
    placement: { assetId, scale: [1, 1, 1], yaw: 0 },
    home: { p: [0, 0, 0] },
    state: { revision: 1, hp: parts.map(part => part.hp) },
  };
  const world = {
    entities: { get: () => ({ transform: { y: 0.7 } }) },
    systems: { destruction: { objects: [object] } },
  } as unknown as SimWorld;
  const outline = new CutawayWalls({
    districts: [],
    composition: { timeOfDay: 'morning' },
    pavingHeight: () => 0,
  } as unknown as DistrictWorld);
  const visible = () => {
    outline.update(world, new Set([ref]), new Set(), true);
    return outline.visible;
  };
  try {
    expect(visible()).toBe(true);
    object.state.hp.fill(0);
    object.state.revision++;
    expect(visible()).toBe(false);
    object.state = { revision: object.state.revision, hp: parts.map(part => part.hp) };
    expect(visible()).toBe(true);
    object.present = false;
    expect(visible()).toBe(false);
  } finally {
    outline.dispose();
  }
});
