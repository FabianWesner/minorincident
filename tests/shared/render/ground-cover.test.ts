import { expect, test } from 'vitest';
import type { LevelViewHost } from '../../../src/render/levelView';
import { DistrictFire } from '../../../src/render/district/DistrictFire';
import { DistrictParts } from '../../../src/render/district/DistrictBuild';
import type { Materials } from '../../../src/render/Materials';
import type { View } from '../../../src/render/View';
import { windPhase } from '../../../src/render/Grass';
import { Foliage } from '../../../src/render/Foliage';
import { Street } from '../../../src/render/district/StreetPlanting';
import { BoxGeometry, type BufferGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { LooseView } from '../../../src/render/loose/LooseView';

test('empty placement families never reach the WebGPU first-instance warm-up', () => {
  const surfaces = [
    {
      surface: 'asphalt',
      polygon: [
        [-7, -3.5],
        [7, -3.5],
        [7, 3.5],
        [-7, 3.5],
      ],
    },
  ];
  const submitted: number[] = [];
  const district = {
    foliage: {
      addGroundCover: (geometry: BufferGeometry, _material: unknown, placements: Matrix4[]) => {
        submitted.push(placements.length);
        geometry.dispose();
      },
    },
    world: { districts: [{ origin: [0, 0], layout: { placements: [], surfaces } }] },
    groundAt: () => 0.1,
    eachPlacement: () => {},
  };
  const camera = new PerspectiveCamera(65, 1.6, 0.1, 80);
  camera.position.set(0, 20, 5);
  camera.lookAt(0, 0, 0);
  const scene = new Street({
    camera,
    quality: () => 'low',
    districts: () => district,
    character: () => undefined,
    materials: { look: {}, fromVertexColors: () => ({ seeThrough: () => {} }) },
  } as unknown as LevelViewHost);
  try {
    expect(submitted.length).toBeGreaterThan(0);
    expect(submitted).not.toContain(0);
  } finally {
    scene.dispose();
  }
});

test('vegetation tracks mutations, restored values and a fresh district without resubmitting unchanged trees', () => {
  const submitted: string[] = [];
  const foliage = {
    syncFire(states: ReadonlyMap<string, string>) {
      submitted.push(states.get('tree') ?? 'absent');
    },
  } as Foliage;
  const fire = new DistrictFire(new DistrictParts(), foliage, new Set());
  const tree = { id: 'tree', state: 'intact' };
  fire.syncVegetationFire([tree]);
  fire.syncVegetationFire([{ ...tree }]);
  tree.state = 'burning';
  fire.syncVegetationFire([tree]);
  tree.state = 'intact';
  fire.syncVegetationFire([tree]);
  fire.reset();
  fire.syncVegetationFire([tree]);
  fire.syncVegetationFire([]);
  expect(submitted).toEqual(['intact', 'burning', 'intact', 'intact', 'absent']);
});

test('ground cover uploads only when the visible placement changes, including same-count swaps', () => {
  const foliage = new Foliage({} as Materials, windPhase());
  const geometry = new BoxGeometry();
  geometry.computeBoundingSphere();
  const material = new MeshBasicMaterial();
  const camera = new PerspectiveCamera(45, 1, 0.1, 40);
  const move = (x: number) => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    foliage.update({ camera } as View);
  };
  try {
    foliage.addGroundCover(geometry, material, [0, 20].map(x => new Matrix4().makeTranslation(x, 0, -5)), false);
    const mesh = foliage.children[0] as InstancedMesh;
    move(0);
    expect(mesh.count).toBe(1);
    const version = mesh.instanceMatrix.version;
    move(1);
    expect(mesh.instanceMatrix.version).toBe(version);
    move(20);
    expect(mesh.count).toBe(1);
    expect(mesh.instanceMatrix.version).toBeGreaterThan(version);
    const pose = new Matrix4();
    mesh.getMatrixAt(0, pose);
    expect(pose.elements[12]).toBe(20);
    move(40);
    expect(mesh.count).toBe(0);
    move(0);
    expect(mesh.count).toBe(1);
    mesh.getMatrixAt(0, pose);
    expect(pose.elements[12]).toBe(0);
  } finally {
    foliage.dispose();
    material.dispose();
  }
});

test('worn crowns exist only for hedge references and stay quiet until worn', () => {
  const foliage = new Foliage(
      { look: { values: { foliageDensity: 1, foliageHeight: 1, windStrength: 1 } } } as Materials,
      windPhase(),
    ),
    material = new MeshBasicMaterial(),
    geometry = new BoxGeometry(),
    camera = new PerspectiveCamera(45, 1, 0.1, 40);
  const ref = (id: string) => {
    const object = new Object3D();
    object.userData.placementId = id;
    object.position.set(0, 1, -5);
    return object;
  };
  const hedges = [ref('hedgeA'), ref('hedgeB')];
  const hedgeBatch = { mesh: new InstancedMesh(geometry, material, 2), references: hedges, material };
  const treeBatch = { mesh: new InstancedMesh(geometry, material, 1), references: [ref('treeA')], material };
  (foliage as unknown as { batches: unknown[] }).batches.push(hedgeBatch, treeBatch);
  camera.updateMatrixWorld();
  const view = { camera, streetLevel: false } as unknown as View;
  try {
    foliage.setWearable(['hedgeA', 'hedgeB']);
    foliage.prepareWorn();
    const worn = foliage.children.filter((child): child is InstancedMesh => child.name.startsWith('worn-crown:'));
    expect(worn).toHaveLength(2);
    expect(worn.every(mesh => mesh.count === 1 && mesh.visible)).toBe(true);
    expect(worn.every(mesh => mesh.material === material)).toBe(true);
    for (const mesh of worn) mesh.onBeforeRender({} as never, {} as never, camera, null as never, null as never, null as never);
    foliage.update(view);
    expect(worn.every(mesh => !mesh.visible && mesh.count === 0)).toBe(true);
    const versions = worn.map(mesh => mesh.instanceMatrix.version);
    for (let i = 0; i < 3; i++) foliage.update(view);
    expect(worn.map(mesh => mesh.instanceMatrix.version)).toEqual(versions);
    foliage.setWorn('hedgeA', 'hedge|bite');
    foliage.update(view);
    const bite = worn.find(mesh => mesh.name === 'worn-crown:hedge|bite')!,
      flat = worn.find(mesh => mesh.name === 'worn-crown:hedge|flat')!;
    expect([bite.count, bite.visible]).toEqual([1, true]);
    expect([flat.count, flat.visible]).toEqual([0, false]);
    foliage.setWorn('hedgeA', 'hedge|bare');
    foliage.update(view);
    expect(hedgeBatch.mesh.count).toBe(1);
    expect(worn.every(mesh => !mesh.visible && mesh.count === 0)).toBe(true);
    foliage.setWorn('hedgeA', null);
    foliage.update(view);
    expect(hedgeBatch.mesh.count).toBe(2);
  } finally {
    foliage.dispose();
    material.dispose();
    geometry.dispose();
  }
});

test('drift leaf callbacks update their own visible slot', () => {
  const foliage = new Foliage(
      { look: { values: { foliageDensity: 1, foliageHeight: 1, windStrength: 1 } } } as Materials,
      windPhase(),
    ),
    geometry = new BoxGeometry();
  geometry.name = 'street-drift';
  geometry.computeBoundingSphere();
  const material = new MeshBasicMaterial(),
    placements = [0, 20].map(x => new Matrix4().makeTranslation(x, 0, -5)),
    callbacks: ((body: { position: Vector3; rotation: Quaternion }) => void)[] = [],
    loose = {
      sheet(_x: number, _z: number, _yaw: number, _leaf: boolean, paint: (body: { position: Vector3; rotation: Quaternion }) => void) {
        callbacks.push(paint);
      },
    } as unknown as LooseView,
    camera = new PerspectiveCamera(45, 1, 0.1, 40);
  const move = (x: number) => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    foliage.update({ camera } as View);
  };
  try {
    foliage.addGroundCover(geometry, material, placements, false, loose, 'leaf');
    const mesh = foliage.children[0] as InstancedMesh,
      matrix = new Matrix4();
    expect(callbacks).toHaveLength(2);
    move(0);
    callbacks[0]({ position: new Vector3(1, 0, -5), rotation: new Quaternion() });
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBeCloseTo(1);
    callbacks[1]({ position: new Vector3(20.5, 0, -5), rotation: new Quaternion() });
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBeCloseTo(1);
    move(20);
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBeCloseTo(20.5);
    callbacks[0]({ position: new Vector3(7, 0, -5), rotation: new Quaternion() });
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBeCloseTo(20.5);
    callbacks[1]({ position: new Vector3(25, 0, -5), rotation: new Quaternion() });
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBeCloseTo(25);
  } finally {
    foliage.dispose();
    material.dispose();
    geometry.dispose();
  }
});

test('planting that hung on something falls with it, is never brought back by a later blast, and returns at a checkpoint', () => {
  const foliage = new Foliage({} as Materials, windPhase());
  const box = new BoxGeometry(0.2, 0.2, 1);
  box.computeBoundingSphere();
  const at = (x: number, y: number) => new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, y, 0);
  const roses = [at(0, 1.6), at(3, 1.6)],
    planters = [at(0, 0)];
  foliage.addGroundCover(box, new MeshBasicMaterial(), roses, true, undefined, 'vine');
  foliage.addGroundCover(box, new MeshBasicMaterial(), planters, true, undefined, 'planter');
  const before = roses[0].elements.slice();
  const fall = () => foliage.dropCover((_kind, x, _y, _z, dx) => x === 0 && Math.abs(dx) > 0.9);
  expect(fall()).toEqual([[0, 0], [0, 0]]);
  expect(fall()).toEqual([]);
  expect(roses[0].getMaxScaleOnAxis()).toBe(0);
  expect(roses[1].getMaxScaleOnAxis()).toBeCloseTo(1);
  foliage.wear(0, 0, 2, true);
  expect(planters[0].getMaxScaleOnAxis()).toBe(0);
  foliage.resetWear();
  roses[0].elements.forEach((v, i) => expect(v).toBeCloseTo(before[i], 5));
  foliage.dispose();
});
