import { GreaterEqualStencilFunc, Group, Mesh, MeshLambertNodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { CharacterView } from '../../../src/render/characters/CharacterView';
import { courierXray } from '../../../src/render/characters/courierDepth';
import { corpseStencil, frozenStencil, livingStencil } from '../../../src/render/characters/figureStencil';
import type { SceneActors } from '../../../src/render/game/SceneActors';
import { SceneReveal } from '../../../src/render/game/SceneReveal';
import { View } from '../../../src/render/View';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

test('a foreground runner gets a locator over the courier without lifting her or the held weapon', () => {
  const view = new View();
  view.camera.position.set(10, 10, 10);
  const current = { x: 0, y: 0.7, z: 0, yaw: 0 };
  const runner = {
    id: 2,
    archetype: 'infected.runner',
    infected: {},
    health: { current: 100 },
    transform: { ...current, x: 0.83, z: 1 },
  };
  const world = {
    entities: { get: () => ({ transform: current }), iterate: () => [runner] },
    systems: {},
  } as unknown as SimWorld;
  const character = new CharacterView(),
    courierMark = new Group(),
    vehicles = { courierOccluded: false };
  const body = new Mesh(undefined, new MeshLambertNodeMaterial());
  const bat = new Mesh(undefined, new MeshLambertNodeMaterial());
  character.add(body);
  body.add(bat);
  const scene = new SceneReveal(world, view, { character, courierMark, vehicles } as unknown as SceneActors, {
    levels: () => [],
    probes: () => null,
    districts: () => null,
  });
  const actor = new MeshLambertNodeMaterial(),
    corpse = new MeshLambertNodeMaterial();
  livingStencil(actor);
  corpseStencil(corpse);
  try {
    courierMark.visible = false;
    scene.updateCourierMark(1, null);
    expect(courierMark.visible).toBe(true);
    scene.updateCourierForeground(current);
    expect(scene.courierForeground).toBe(false);
    const version = bat.material.version;
    for (const hull of [false, true, false]) {
      vehicles.courierOccluded = hull;
      scene.updateCourierForeground(current);
      expect(courierXray.value).toBe(Number(hull));
      for (const mesh of [body, bat]) {
        const material = mesh.material;
        expect(material.depthTest).toBe(true);
        expect(mesh.renderOrder > 0).toBe(hull);
        // GREATER_EQUAL compares the reference against the stored value. A hull x-ray may
        // overlap itself but must fail on an already visible living character.
        expect(material.stencilFunc).toBe(GreaterEqualStencilFunc);
        const accepts = (pixel: number) => (material.stencilRef & material.stencilFuncMask) >= (pixel & material.stencilFuncMask);
        const own = material.stencilRef & material.stencilWriteMask;
        expect(accepts(0)).toBe(true);
        expect(accepts(own)).toBe(true);
        expect(accepts(actor.stencilRef & actor.stencilWriteMask)).toBe(!hull);
        expect(own & corpse.stencilFuncMask).toBe(corpse.stencilRef);
      }
      expect(bat.material.version).toBe(version);
    }
  } finally {
    character.setForeground(false, false);
    character.dispose();
    body.geometry.dispose();
    bat.geometry.dispose();
    for (const material of [body.material, bat.material, actor, corpse]) material.dispose();
  }
});

test('in the street she is marked only behind somebody, and never through her own eyes', () => {
  const view = new View();
  const current = { x: 0, y: 0.72, z: 0, yaw: 0 };
  const person = (id: number, x: number, z: number) => ({ id, archetype: 'infected.runner', infected: {}, health: { current: 100 }, transform: { ...current, x, z } });
  let others: object[] = [];
  const world = { entities: { get: () => ({ transform: current }), iterate: () => others }, systems: {} } as unknown as SimWorld;
  const courierMark = new Group();
  const scene = new SceneReveal(world, view, { courierMark } as unknown as SceneActors, { levels: () => [], probes: () => null, districts: () => null });
  const marked = (...now: object[]) => {
    others = now;
    view.camera.position.set(0, 1.7, 3);
    scene.updateCourierMark(1, null);
    return courierMark.visible;
  };
  const crowd = [1.2, -1.2, 1.6, -1.6, 0.9].map((x, k) => person(k + 2, x, -0.8));
  const beside = person(9, 0.6, 1.5);
  // From above a crowd round her is reason enough.
  expect(marked(...crowd)).toBe(true);
  view.heroLevel = true;
  expect(marked(...crowd)).toBe(false);
  expect(marked(beside)).toBe(false);
  expect(marked(person(10, 0.05, 1.5))).toBe(true);
  view.eye = { heading: 0, pitch: 0, turn: () => {} };
  expect(marked(person(10, 0.05, 1.5))).toBe(false);
});

test('a frozen body yields to living silhouettes only from above, even after switching back', () => {
  const body = new MeshLambertNodeMaterial();
  for (const street of [false, true, false]) {
    frozenStencil(body, street);
    expect(body.stencilFunc).toBe(GreaterEqualStencilFunc);
    expect(body.stencilWriteMask).toBe(0);
    expect(body.depthTest).toBe(true);
    for (const pixel of [0, 1, 3])
      expect((body.stencilRef & body.stencilFuncMask) >= (pixel & body.stencilFuncMask)).toBe(street || pixel === 0);
  }
});
