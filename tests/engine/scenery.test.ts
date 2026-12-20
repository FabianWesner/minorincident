import { expect, test } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, Object3D, Vector3 } from 'three/webgpu';
import { levelIds } from '../../src/sim/level/level';
import { resolvePosition } from '../../src/content/districts/validate';
import { loadLevel } from '../../tools/sim-runner/load';
import { SceneryHits } from '../../src/sim/combat/SceneryHits';
import { SceneryView } from '../../src/render/district/SceneryView';
import { InstancedGroup } from '../../src/render/InstancedGroup';
import { finishes, surfaceFinish } from '../../src/render/district/ImpactSurface';
import type { SimWorld } from '../../src/sim/root/SimWorld';

test('all weapon families reach a real batched surface, respect short rays and retain the nearest marks', () => {
  const geometry = new BoxGeometry(6, 4, 0.1),
    material = new MeshBasicNodeMaterial(),
    scene = new Group();
  const refs = [new Object3D(), new Object3D()];
  refs[0].position.z = -1;
  refs[1].userData.placementId = 'front';
  const batch = new InstancedGroup(new Mesh(geometry, material), refs);
  batch.name = 'inst:prop.crowd-fence';
  scene.add(batch);
  scene.updateMatrixWorld();
  const view = new SceneryView(),
    scenery = new SceneryHits();
  const world = { entities: { restoreEpoch: 0 }, systems: { combat: { scenery } } } as unknown as SimWorld;
  const viewer = new Vector3(0, 0, 2);
  const fire = (action: string, range: number) => scenery.ray(action, viewer, { x: 0, z: -1 }, range);
  fire('weapon.handgun', 1);
  view.update(scene, world, viewer, null);
  expect(view.stamps).toHaveLength(0);
  for (const name of ['handgun', 'army-mg', 'shotgun', 'fire-axe', 'bat', 'fists', 'rocket-launcher']) fire('weapon.' + name, 5);
  view.update(scene, world, viewer, null);
  expect(view.stamps).toHaveLength(7);
  expect(view.stamps.every(s => s.id === 'front' && s.finish === 'metal' && s.normal.z > 0.99)).toBe(true);
  scenery.explosion('weapon.rocket-launcher', { x: 0, z: 0.2 }, 1, 4);
  view.update(scene, world, viewer, null);
  expect(view.stamps.some(s => s.blast > 0)).toBe(true);
  const stamp = view.stamps[0];
  view.stamp({ ...stamp, point: new Vector3(50, 0, 0) }, 'distant', 0, viewer, viewer);
  for (let i = 0; i < 512; i++) fire('weapon.army-mg', 5);
  expect(scenery.pending.length).toBe(96);
  while (view.stamps.length < 512) view.stamp(stamp, 'local', 0, viewer, viewer);
  view.stamp(stamp, 'last', 0, viewer, viewer);
  expect(view.stamps).toHaveLength(512);
  expect(view.stamps[0]).toBe(stamp);
  expect(view.stamps.some(s => s.action === 'distant')).toBe(false);
  expect(view.geometry.drawRange.count).toBe(view.geometry.getAttribute('position').count);
  view.dispose();
  batch.dispose();
  material.dispose();
  geometry.dispose();
});
test('a named surface takes precedence over its shell', () => {
  expect(surfaceFinish('bld.house-a', 'window-light')).toBe('glass');
  expect(surfaceFinish('bld.house-a', 'door')).toBe('wood');
  expect(surfaceFinish('prop.keeper-rail')).toBe('metal');
  expect(surfaceFinish('prop.privacy-fence')).toBe('wood');
  expect(
    new Set(
      [
        'bld.house-a',
        'bld.mainstreet-brick',
        'prop.zoo-rock-cover',
        'veh.wreck',
        'prop.bench',
        'prop.glass',
        'prop.hedge',
        'prop.tent',
        'earth',
        'water-surface',
      ].map(id => surfaceFinish(id)),
    ),
  ).toEqual(new Set(Object.keys(finishes)));
});

function routes(world: SimWorld) {
  const district = world.systems.districts!,
    nav = district.nav;
  const reachable = nav.flood(district.playerStart);
  return district.districts.map(d => {
    const points = [...d.layout.roads.nodes.map(n => n.point), ...d.gameplay.objectives.map(o => resolvePosition(o.position, d.layout))];
    return {
      roads: structuredClone(d.layout.roads),
      bounds: structuredClone(d.layout.bounds),
      excluded: structuredClone(d.layout.walkable.excluded),
      reachable: points.map(p => reachable[nav.index(p[0] + d.origin[0], p[1] + d.origin[1])]),
    };
  });
}
test.each([...levelIds])('%s demolition preserves the mission route, border geometry and protected cover', async level => {
  const world = await loadLevel(level, 1);
  try {
    const district = world.systems.districts!,
      destruction = world.systems.destruction;
    const borders = structuredClone(district.boundaries);
    const route = routes(world);
    const removable = destruction?.partWalls() ?? new Set();
    const fixed = world.systems.interactables!.walls.filter(w => !removable.has(w));
    const protectedStates = () => destruction?.objects.filter(o => o.protected).map(o => structuredClone(o.state));
    const saved = protectedStates();
    for (const o of destruction?.objects ?? []) {
      for (const [part, p] of o.parts.entries())
        destruction!.damage({ object: o, part, distance: 0, normal: [0, 1, 0], local: p.bounds.min }, 'weapon.rocket-launcher', 1e7);
      if (!o.protected && o.present)
        expect(
          o.state.hp.every(hp => hp === 0),
          o.id,
        ).toBe(true);
    }
    expect(protectedStates()).toEqual(saved);
    expect(district.boundaries).toEqual(borders);
    expect(fixed.every(w => world.systems.interactables!.walls.includes(w))).toBe(true);
    expect(routes(world)).toEqual(route);
  } finally {
    world.dispose();
  }
});

test('player input emits separate bounded pellet rays without any destruction opt-ins', async () => {
  const world = await loadLevel('L7', 1);
  try {
    const combat = world.systems.combat!;
    combat.damage.god = true;
    combat.setLoadout(['weapon.shotgun'], ['weapon.grenade']);
    world.setInput({ aim: { x: 1, z: 0 }, aimSource: 'pointer', left: { down: true, held: true, up: false } });
    for (let i = 0; i < 25; i++) world.update();
    const shots = combat.scenery.pending.filter(r => r.action === 'weapon.shotgun');
    expect(shots.length).toBeGreaterThan(1);
    expect(new Set(shots.map(s => s.direction.z)).size).toBeGreaterThan(1);
    const before = combat.snapshot();
    combat.scenery.pending.length = 0;
    expect(combat.snapshot()).toEqual(before);
  } finally {
    world.dispose();
  }
});
