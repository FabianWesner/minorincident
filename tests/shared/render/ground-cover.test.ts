import { expect, test } from 'vitest';
import type { LevelViewHost } from '../../../src/render/levelView';
import { DistrictFire } from '../../../src/render/district/DistrictFire';
import { DistrictParts } from '../../../src/render/district/DistrictBuild';
import type { Foliage } from '../../../src/render/Foliage';
import { Street } from '../../../src/render/district/StreetPlanting';
import { type BufferGeometry, type Matrix4, PerspectiveCamera } from 'three';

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
