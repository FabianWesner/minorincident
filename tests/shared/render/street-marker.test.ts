import { LureMarkers } from '../../../src/render/vfx/LureMarkers';
import { expect, test } from 'vitest';
import type { Mesh } from 'three';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { ObjectiveMarker } from '../../../src/render/ObjectiveMarker';

test('a wall hides the street destination and switching back restores the Game materials', () => {
  const marker = new ObjectiveMarker({ systems: { missions: { state: { phase: 'playing' } } } } as unknown as SimWorld);
  const ring = { anchor: { x: 2, z: 3, radius: 2 }, reached: false };
  const materials = () => marker.children.map(o => (o as Mesh).material);
  const depth = () => materials().map(m => !Array.isArray(m) && m.depthTest);
  try {
    marker.update(false, 1, { ring });
    const game = materials();
    expect(depth()).toEqual([true, false]);
    marker.update(false, 1, { ring, street: true, throughWalls: true });
    expect(depth()).toEqual([true, true]);
    marker.update(false, 1, { ring });
    expect(materials()[1]).toBe(game[1]);
    expect(depth()).toEqual([true, false]);
  } finally {
    marker.dispose();
  }
});

test('both layers of companion pins respect cover only at street height', () => {
  const pins = new LureMarkers({ entities: { iterate: () => [] } } as unknown as SimWorld);
  try {
    for (const street of [false, true, false]) {
      pins.update(undefined, street);
      for (const mesh of pins.children as Mesh[]) expect(mesh.material).toMatchObject({ depthTest: street });
    }
  } finally {
    pins.dispose();
  }
});
