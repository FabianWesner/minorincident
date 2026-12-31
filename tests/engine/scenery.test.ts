import { split } from '../../src/render/DestructionView';
import { WalkGrid } from '../../src/sim/world/WalkGrid';
import { rubbleGround } from '../../src/render/district/rubbleGround';
import { ruinDetails } from '../../src/render/district/RuinDetails';
import { captureSeams, restoreSeams } from '../../src/sim/missions/checkpointSeams';
import { breakableRole, type Fracture } from '../../src/sim/destruction/FacadeDamage';
import { expect, test } from 'vitest';
import { BoxGeometry, DoubleSide, Raycaster, Group, Mesh, MeshBasicNodeMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three/webgpu';
import { levelIds } from '../../src/sim/level/level';
import { resolvePosition } from '../../src/content/districts/validate';
import { loadLevel } from '../../tools/sim-runner/load';
import { SceneryHits } from '../../src/sim/combat/SceneryHits';
import { SceneryView } from '../../src/render/district/SceneryView';
import { InstancedGroup } from '../../src/render/InstancedGroup';
import { prepareOcclusionGeometry } from '../../src/render/OcclusionGeometry';
import { ImpactSurface, MAX_CANDS, MAX_SCAN_TRIS, finishes, reachWork, surfaceFinish } from '../../src/render/district/ImpactSurface';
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
test('handgun-class bullets mark walls with the pistol impact without automatic scatter', () => {
  const geometry = new BoxGeometry(6, 4, 0.1),
    material = new MeshBasicNodeMaterial(),
    scene = new Group(),
    wall = new Mesh(geometry, material);
  wall.userData.scenery = 'prop.crowd-fence';
  scene.add(wall);
  scene.updateMatrixWorld();
  for (const action of ['weapon.machine-gun', 'weapon.army-mg']) {
    const view = new SceneryView(),
      scenery = new SceneryHits(),
      world = { entities: { restoreEpoch: 0 }, systems: { combat: { scenery } } } as unknown as SimWorld,
      eye = new Vector3(0, 0, 2);
    for (let i = 0; i < 7; i++) scenery.ray(action, eye, { x: 0, z: -1 }, 4);
    view.update(scene, world, eye, null);
    expect(view.stamps, action).toHaveLength(7);
    expect(view.stamps.every(s => s.point.x === view.stamps[0].point.x && s.point.y === view.stamps[0].point.y && s.point.z === view.stamps[0].point.z)).toBe(true);
    view.dispose();
  }
  geometry.dispose();
  material.dispose();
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
    const feed = world.systems.combat!.scenery;
    for (const d of district.districts)
      for (const p of d.decay.placements) {
        if (!breakableRole(p)) continue;
        const at = { x: p.position[0] + d.origin[0], z: p.position[2] + d.origin[1] };
        for (let i = 0; i < 3; i++) feed.explosion('weapon.rocket-launcher', at, 1.3, 16, 180);
      }
    for (const state of feed.damage!.states.values()) expect(state.collapsed, state.id).toBe(true);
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

test('street facade goes from a local cut to a breach and a collapsed shell, with reversible checkpoint state', async () => {
  const world = await loadLevel('L7', 1);
  try {
    const feed = world.systems.combat!.scenery;
    const target = { x: -12, z: -23.74 };
    const shot = () => feed.ray('weapon.army-mg', { x: target.x, y: 1.55, z: -20 }, { x: 0, z: -1 }, 9);
    const before = captureSeams(world);
    shot();
    expect(feed.damage!.states.size).toBe(1);
    expect(feed.damage!.revision).toBe(0);
    for (let i = 0; i < 8; i++) shot();
    const [building] = feed.damage!.snapshot();
    expect(building.cuts.some(c => c.remaining === 0)).toBe(true);
    const rocket = () => feed.explosion('weapon.rocket-launcher', target, 1.55, 6, 180);
    rocket();
    const snapshot = captureSeams(world);
    expect(feed.damage!.states.get(building.id)?.blasts).toBe(1);
    rocket();
    rocket();
    const ruined = feed.damage!.snapshot();
    expect(ruined.find(s => s.id === building.id)?.collapsed).toBe(true);
    restoreSeams(world, snapshot, 0);
    expect(feed.pending.length).toBe(0);
    expect(feed.damage!.states.get(building.id)?.collapsed).toBe(false);
    rocket();
    rocket();
    expect(feed.damage!.snapshot()).toEqual(ruined);
    restoreSeams(world, before, 0);
    expect(feed.damage!.states.size).toBe(0);
  } finally {
    world.dispose();
  }
});

test('named window loses its pane after the initial crack, while a protected placement keeps its original shell', () => {
  const make = (protectedShell: boolean) => {
    const placement = {
      assetId: 'bld.house-a',
      id: 'house',
      position: [0, 0, 0],
      visualAabb: { min: [-4, 0, -4], max: [4, 5, 4] },
      scale: [1, 1, 1],
      yaw: 0,
      ...(protectedShell ? { destruction: { class: 'masonry', indestructible: true } } : {}),
    };
    const district = {
      id: 'district',
      origin: [0, 0],
      gameplay: { objectives: [], interactables: [] },
      decay: { placements: [placement] },
    };
    return new SceneryHits({ systems: { districts: { districts: [district] } } } as unknown as SimWorld);
  };
  const exposed = make(false),
    protectedShell = make(true);
  for (const feed of [exposed, protectedShell]) {
    const shot = () => feed.ray('weapon.handgun', { x: 5, z: 0.65, y: 1.55 }, { x: -1, z: 0 }, 6);
    shot();
    expect(feed.damage!.revision).toBe(0);
    shot();
    expect(feed.pending.length).toBe(2);
  }
  expect(exposed.damage!.snapshot()[0].cuts[0]).toMatchObject({ kind: 'glass', remaining: 0 });
  expect(protectedShell.damage!.states.size).toBe(0);
});

test('a real clipped facade retains the surround and has a solid interior behind the cut', () => {
  const shell = new BoxGeometry(6, 4, 0.2).translate(0, 2, 0);
  const cut: Fracture = {
    kind: 'breach',
    remaining: 0,
    at: [0, 1.35, 0.1],
    normal: [0, 0, 1],
    bounds: { min: [-1.6, 0.16, -1], max: [1.6, 3, 1] },
  };
  const { geometry } = split(shell, [cut], true);
  const inside = ruinDetails({ id: 'facade', revision: 1, blasts: 1, role: 'facade', collapsed: false, cuts: [cut] }, { x: 6, y: 4, z: 6 });
  const material = new MeshBasicNodeMaterial({ side: DoubleSide });
  const ray = new Raycaster(new Vector3(0, 1.4, 3), new Vector3(0, 0, -1));
  expect(ray.intersectObject(new Mesh(geometry, material))).toHaveLength(0);
  expect(ray.intersectObject(new Mesh(inside, material)).length).toBeGreaterThan(0);
  ray.ray.origin.x = 2;
  expect(ray.intersectObject(new Mesh(geometry, material)).length).toBeGreaterThan(0);
  shell.dispose();
  geometry.dispose();
  inside.dispose();
  material.dispose();
});

test('indexed paving hits match the mesh ray under translation, rotation, scale and a short range', () => {
  const road = new Mesh(new BoxGeometry(20, 0.2, 10, 12, 1, 12), new MeshBasicNodeMaterial());
  road.userData.scenery = 'stone';
  road.position.set(6, 0.1, -3);
  road.rotation.z = 0.1;
  road.scale.set(1.2, 1.6, 0.8);
  road.updateMatrixWorld();
  const surfaces = new ImpactSurface();
  surfaces.collect(road);
  const trace = (range: number) => surfaces.trace(new Vector3(6.11, 3, -3.2), new Vector3(0, -1, 0), range);
  const mesh = trace(4)!;
  expect(prepareOcclusionGeometry(road.geometry)).toBeDefined();
  const hit = trace(4)!;
  expect(hit.point.distanceTo(mesh.point)).toBeLessThan(1e-6);
  expect(hit.normal.distanceTo(mesh.normal)).toBeLessThan(1e-6);
  expect(hit.finish).toBe(mesh.finish);
  expect(trace(2)).toBeUndefined();
});

test('rotated, scaled ruins keep the collapse inside and settle even long beams on the road and raised kerb', () => {
  const ref = new Object3D();
  ref.position.set(1, 0.1, 2);
  ref.scale.set(2, 1, 1);
  ref.rotation.y = Math.PI / 2;
  const nav = new WalkGrid([0, 0], [60, 60]);
  for (let z = 0; z < 22; z++) for (let x = 0; x < 60; x++) nav.cells[nav.index(x, z)] = 1;
  const lane = rubbleGround({ nav, supportBelow: x => (x > 11 ? 0.2 : 0) }, ref, [10, 20]);
  expect(lane(-1, 0)).toBeUndefined();
  expect(lane(-1, 0, 1)).toBeCloseTo(-0.1);
  expect(lane(1, 1)).toBeCloseTo(0.1);
  const state = { id: 'shell', role: 'facade', revision: 1, blasts: 3, collapsed: true } as const;
  const size = { x: 10, y: 8, z: 8 };
  const geometry = ruinDetails({ ...state, cuts: [] }, size, lane);
  const pos = geometry.getAttribute('position');
  let tall = 0, flat = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getX(i) > 0) {
      expect(pos.getY(i) + 0.1 - (pos.getZ(i) > 0 ? 0.2 : 0)).toBeLessThan(0.025);
      flat++;
    } else if (pos.getY(i) > 1) tall++;
  }
  expect(flat).toBeGreaterThan(500);
  expect(tall).toBeGreaterThan(0);
  geometry.dispose();
  const bench = ruinDetails({ ...state, role: 'fixture', cuts: [] }, { x: 0.7, y: 1, z: 2 });
  bench.computeBoundingBox();
  expect(bench.boundingBox!.min.x).toBeGreaterThanOrEqual(-0.35);
  expect(bench.boundingBox!.max.z).toBeLessThanOrEqual(1);
  bench.dispose();
});

test('a scar follows the hit leaf through a swing, LOD change and slide without moving its neighbours', () => {
  const scene = new Group(), model = new Group(), ref = new Object3D(), other = new Object3D();
  const leaf = new Mesh(new BoxGeometry(2, 2, 0.1).translate(1, 0, 0), new MeshBasicNodeMaterial());
  leaf.userData.door = 'leaf';
  leaf.position.x = 1;
  const wall = new Mesh(new BoxGeometry(1, 2, 0.1), leaf.material);
  model.add(leaf, wall);
  other.position.x = 5;
  const batch = new InstancedGroup(model, [ref, other]), next = new InstancedGroup(model, [ref]);
  batch.name = next.name = 'inst:bld.shop';
  batch.position.x = next.position.x = 12;
  scene.add(batch);
  scene.updateMatrixWorld();
  const view = new SceneryView(), scenery = new SceneryHits();
  const world = { entities: { restoreEpoch: 0 }, systems: { combat: { scenery } } } as unknown as SimWorld;
  const eye = new Vector3(14, 0, 3);
  for (const x of [14, 12, 19]) scenery.ray('weapon.handgun', { x, y: 0, z: 3 }, { x: 0, z: -1 }, 4);
  const draw = () => view.update(scene, world, eye, null);
  draw();
  const [hit, fixed, neighbour] = view.stamps;
  expect(hit.point.x).toBeCloseTo(14);
  batch.pose('leaf', Math.PI / 2, ref);
  draw();
  expect(hit.point.x).toBeCloseTo(13.05);
  expect(hit.point.z).toBeCloseTo(-1);
  expect(hit.normal.x).toBeCloseTo(1);
  scene.remove(batch);
  scene.add(next);
  batch.references.shift();
  next.pose('leaf', 0, ref);
  next.slide('leaf', 2, ref);
  draw();
  expect(hit.point.x).toBeCloseTo(14);
  expect(hit.point.y).toBeCloseTo(2);
  expect(fixed.point.x).toBeCloseTo(12);
  expect(fixed.point.y).toBe(0);
  expect(neighbour.point.x).toBeCloseTo(19);
  expect(neighbour.point.z).toBeCloseTo(0.05);
  view.dispose();
  batch.dispose();
  next.dispose();
  wall.geometry.dispose();
  leaf.geometry.dispose();
  leaf.material.dispose();
});

test('a loose moving gate carries its mark until its model is removed', () => {
  const scene = new Group(), gate = new Group();
  const mesh = new Mesh(new BoxGeometry(2, 2, 0.1), new MeshBasicNodeMaterial());
  mesh.userData.scenery = 'prop.gate';
  scene.add(gate);
  gate.add(mesh);
  const view = new SceneryView(), scenery = new SceneryHits();
  const world = { entities: { restoreEpoch: 0 }, systems: { combat: { scenery } } } as unknown as SimWorld;
  const eye = new Vector3(0, 0, 3);
  scenery.ray('weapon.handgun', eye, { x: 0, z: -1 }, 4);
  const draw = () => view.update(scene, world, eye, null);
  draw();
  gate.position.y = 3;
  draw();
  expect(view.stamps[0].point.y).toBeCloseTo(3);
  scene.remove(gate);
  draw();
  expect(view.geometry.getAttribute('position').array.every(n => n === 0)).toBe(true);
  view.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test('a moving hull keeps external scars without blocking fire from its own hatch', () => {
  const scene = new Group();
  const hull = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicNodeMaterial());
  hull.userData.scenery = 'veh.apc';
  hull.userData.sceneryVehicle = 42;
  scene.add(hull);
  const surface = new ImpactSurface();
  const trace = () => surface.trace(new Vector3(0, 0, 3), new Vector3(0, 0, -1), 4);
  surface.collect(scene, 41);
  const hit = trace()!;
  expect(hit.finish).toBe('metal');
  const local = hit.point.clone().applyMatrix4(hull.matrixWorld.clone().invert());
  hull.position.x = 9;
  hull.rotation.y = Math.PI / 2;
  expect(local.applyMatrix4(hit.motion!(hull.matrixWorld.clone())!).x).toBeCloseTo(10);
  hull.position.x = 0;
  surface.collect(scene, 42);
  expect(trace()).toBeUndefined();
  hull.geometry.dispose();
  hull.material.dispose();
});

test('existing bullet holes shrink at eye level and return exactly in Game, without reviving removed marks', () => {
  const view = new SceneryView();
  const point = new Vector3(), normal = new Vector3(0, 0, 1);
  for (const id of ['kept', 'removed']) {
    view.stamp({ point, normal, finish: 'brick', id }, 'weapon.handgun', 0, normal, point);
  }
  view.discard('removed');
  const positions = () => Array.from(view.geometry.getAttribute('position').array.slice(0, 576));
  const game = positions();
  expect(Math.max(...game)).toBeGreaterThan(0.1);
  view.setStreet(true);
  expect(Math.max(...positions().map(Math.abs))).toBeLessThan(0.023);
  expect(positions().slice(288).every(x => x === 0)).toBe(true);
  view.setStreet(false);
  expect(positions()).toEqual(game);
  view.dispose();
});

test('surface reach bounds scanned triangles and touch checks on a 20,000-triangle wall and skips distant or off-screen hits', () => {
  const geometry = new PlaneGeometry(10, 4, 100, 100);
  expect(geometry.index!.count / 3).toBe(20000);
  const material = new MeshBasicNodeMaterial();
  const scene = new Group();
  const wall = new Mesh(geometry, material);
  wall.userData.scenery = 'bld.mainstreet-brick';
  scene.add(wall);
  scene.updateMatrixWorld();

  const view = new SceneryView();
  const scenery = new SceneryHits();
  const world = { entities: { restoreEpoch: 0 }, systems: { combat: { scenery } } } as unknown as SimWorld;

  // Single close bullet on the 20,000-triangle wall: strictly bounded work (counted, not timed).
  reachWork.reset();
  scenery.ray('weapon.handgun', { x: 0, y: 0, z: 3 }, { x: 0, z: -1 }, 6);
  view.update(scene, world, new Vector3(0, 0, 3), null);
  expect(view.stamps).toHaveLength(1);
  expect(reachWork.scans).toBeGreaterThan(0);
  expect(reachWork.scans).toBeLessThanOrEqual(MAX_SCAN_TRIS);
  expect(reachWork.candidates).toBeLessThanOrEqual(MAX_CANDS);
  expect(reachWork.touchChecks).toBeLessThanOrEqual(MAX_CANDS * MAX_CANDS);

  // Full blast (up to 16 wall rays) on the 20,000-triangle wall: bounded per-ray work.
  reachWork.reset();
  scenery.explosion('weapon.grenade', { x: 0, z: 0.6 }, 1.0, 4);
  view.update(scene, world, new Vector3(0, 0, 3), null);
  expect(view.stamps.length).toBeGreaterThan(1);
  expect(reachWork.scans).toBeLessThanOrEqual(17 * MAX_SCAN_TRIS);
  expect(reachWork.candidates).toBeLessThanOrEqual(17 * MAX_CANDS);
  expect(reachWork.touchChecks).toBeLessThanOrEqual(17 * MAX_CANDS * MAX_CANDS);

  // Distant hit (>24 m from viewer): skips surfaceReach entirely (0 scans) and uses a small fixed mark.
  reachWork.reset();
  scenery.ray('weapon.handgun', { x: 0, y: 0, z: 3 }, { x: 0, z: -1 }, 6);
  view.update(scene, world, new Vector3(0, 0, 40), null);
  expect(reachWork.scans).toBe(0);
  const farSlot = view.stamps.length - 1;
  const posAttr = view.geometry.getAttribute('position');
  let maxRadius = 0;
  for (let i = farSlot * 96; i < (farSlot + 1) * 96; i++) {
    maxRadius = Math.max(maxRadius, Math.hypot(posAttr.getX(i), posAttr.getY(i)));
  }
  expect(maxRadius).toBeGreaterThan(0.02);
  expect(maxRadius).toBeLessThan(0.09);

  // Off-screen hit (behind camera frustum): skips surfaceReach entirely (0 scans).
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 3);
  camera.lookAt(0, 0, 10); // looking away from the wall at z=0
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  view.onBeforeRender(null as never, scene as never, camera, view.geometry, view.material, null as never);
  reachWork.reset();
  scenery.ray('weapon.handgun', { x: 0, y: 0, z: 3 }, { x: 0, z: -1 }, 6);
  view.update(scene, world, new Vector3(0, 0, 3), null);
  expect(reachWork.scans).toBe(0);

  view.dispose();
  geometry.dispose();
  material.dispose();
});
