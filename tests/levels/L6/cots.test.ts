import { Matrix4, MeshBasicMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { restBays, ShelterBeds } from '../../../src/levels/L6/views/shelter';
import { viewProbes } from '../../../src/presentation/ViewQa';
import type { LevelViewHost } from '../../../src/render/levelView';

test('each cot waits for its own occupant to stand, then folds over 24 ticks', () => {
  const survivors = [{ id: 2, status: 'shelter' }, { id: 3, status: 'shelter' }];
  const entities = new Map(survivors.map(({ id }, index) => {
    const [x, z] = restBays[index];
    return [id, { civilian: { state: 'calm', story: { clip: 'death-side' }, schedule: [{ target: { x, z } }] } }];
  }));
  const world = { tick: 100, entities, systems: { missions: { state: { l6: { survivors } } } } };
  const host = { world, materials: { shaded: () => new MeshBasicMaterial() }, npcs: () => null };
  const beds = new ShelterBeds(host as unknown as LevelViewHost);
  const height = (index: number) => {
    const matrix = new Matrix4();
    beds.mesh.getMatrixAt(index, matrix);
    return matrix.elements[5];
  };
  const previous = viewProbes.figures;
  try {
    viewProbes.figures = { seated: (id: number) => id === 3 && world.tick < 130 } as typeof previous;
    for (const row of survivors) row.status = 'following';
    beds.update();
    world.tick += 12;
    beds.update();
    expect(height(0)).toBeCloseTo(0.525);
    expect(height(1)).toBe(1);
    world.tick = 130;
    beds.update();
    expect(height(0)).toBeCloseTo(0.05);
    expect(height(1)).toBe(1);
    world.tick += 24;
    beds.update();
    expect(height(1)).toBeCloseTo(0.05);
  } finally {
    viewProbes.figures = previous;
    beds.mesh.material.dispose();
    beds.mesh.geometry.dispose();
    beds.mesh.dispose();
  }
});
