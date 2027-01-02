import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Quaternion, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { expect, test, vi } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { buildingDoors } from '../../../src/data/buildingDoors';
import { View, feetOffset } from '../../../src/render/View';
import { deferred } from '../../../src/presentation/deferred';
import type { LevelViewHost } from '../../../src/render/levelView';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { entranceLights, throughBars } from '../../../src/levels/L1/views/clinic';
import { ParcelShots, behindPlants } from '../../../src/levels/L1/views/parcelShots';
import { loadMission } from '../../../tools/sim-runner/load';

/** The building as it is drawn, with its door leaves open. */
async function drawn(world: SimWorld, asset: string) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const file = await io.read(`assets/collision/${asset}.glb`),
    points: number[] = [],
    v = new Vector3();
  const district = world.systems.districts!.districts.find(d => d.layout.placements.some(p => p.assetId === asset))!,
    { position, yaw } = district.layout.placements.find(p => p.assetId === asset)!;
  const place = new Matrix4()
    .makeTranslation(position[0] + district.origin[0], position[1], position[2] + district.origin[1])
    .multiply(new Matrix4().makeRotationY(yaw));
  const leaves = new Map(buildingDoors[asset].leaves.map(l => [l.node, l.open]));
  type Node = ReturnType<ReturnType<typeof file.getRoot>['listNodes']>[number];
  const walk = (node: Node, onto: Matrix4) => {
    const at = onto.clone().multiply(new Matrix4().fromArray(node.getMatrix())),
      open = leaves.get(node.getName());
    if (open !== undefined) at.multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), open)));
    for (const part of node.getMesh()?.listPrimitives() ?? []) {
      const from = part.getAttribute('POSITION')!,
        index = part.getIndices()!;
      for (let i = 0; i < index.getCount(); i++) points.push(...v.fromArray(from.getElement(index.getScalar(i), [])).applyMatrix4(at));
    }
    for (const child of node.listChildren()) walk(child, at);
  };
  for (const node of file.getRoot().listScenes()[0].listChildren()) walk(node, place);
  const bvh = new MeshBVH(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3)));
  /** Metres from here that way to the next surface. */
  const reach = (from: Vector3, way: Vector3) => bvh.raycastFirst(new Ray(from, way), DoubleSide)?.distance ?? Infinity;
  return {
    reach,
    occludesSegment: (from: Vector3, to: Vector3) => reach(from, to.clone().sub(from).normalize()) < from.distanceTo(to) - 0.01,
  };
}

const buildings = new Map<string, ReturnType<typeof drawn>>();
/** The simulation takes a page for a browser, so there is one only while the view looks at it. */
function inPage(look: () => void) {
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  look();
  vi.unstubAllGlobals();
}

/** Plays the hand-over as the game does, with her at this place, and looks at each picture of it. */
async function play(anchor: 'parcel-counter' | 'lab-door', dx: number, dz: number, hold = 1) {
  const { world, mission } = await loadMission('L1', 1),
    annex = anchor === 'lab-door',
    at = mission.def.anchors[anchor],
    player = world.entities.get(1)!,
    l1 = mission.state.l1!;
  const x = at.x + dx * hold,
    z = at.z + dz * hold;
  if (!world.solids.clear({ x, y: player.transform.y, z }, 0.35, 1)) return void world.dispose();
  const asset = annex ? 'bld.clinic-annex' : 'bld.courier-depot';
  if (!buildings.has(asset)) buildings.set(asset, drawn(world, asset));
  const walls = await buildings.get(asset)!;
  const view = new View();
  view.reset(player.transform);
  view.camera.aspect = 16 / 9;
  const host = { world, view, character: () => undefined, districts: () => ({ occlusion: walls }) } as unknown as LevelViewHost;
  const parcel = new ParcelShots(host),
    faults: string[] = [],
    taken: string[] = [];
  const put = () => Object.assign(player.transform, { x, z });
  if (annex) {
    mission.completeObjective('pickup');
    l1.carrying = true;
  }
  const from = world.tick;
  // Both fronts look south.
  const { x: deep } = buildingDoors[asset],
    building = world.systems.districts!.districts.flatMap(d => d.layout.placements.filter(q => q.assetId === asset).map(q => q.position[2] + d.origin[1]))[0],
    doorZ = building + deep;
  let running = false,
    point = new Vector3();
  while (world.tick - from < 1200) {
    if (!running) put();
    world.applyInput({ ...emptyInput(), interact: !running }, 'keyboard');
    world.update();
    inPage(() => parcel.update());
    const beat = l1.beat;
    if (!running && !beat) continue;
    running = true;
    const shot = view.filmShot;
    if (!shot) {
      if (!view.filmFallback) break;
      faults.push('no place for the lens');
      continue;
    }
    const size = (shot as unknown as { current: { size: string } }).current.size,
      age = parcel.contactAge,
      lens = shot.position,
      floor = player.transform.y - feetOffset,
      other = world.entities.get(annex ? l1.techId : l1.clerkId ?? 0);
    view.camera.position.copy(lens);
    view.camera.lookAt(shot.target);
    view.camera.fov = shot.fov;
    view.camera.updateProjectionMatrix();
    view.camera.updateMatrixWorld();
    // The lens has room round it and lies above the hips of both.
    for (let k = 0; k < 8; k++)
      if (walls.reach(lens, point.set(Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4))) < 0.12) faults.push(`${size}: the lens touches a wall`);
    if (lens.y - floor < 1) faults.push(`${size}: the lens is only ${(lens.y - floor).toFixed(2)} m high`);
    if (annex && throughBars(lens, shot.target)) faults.push(`${size}: through the railing`);
    if (size !== 'close') {
      const here = parcel.lingering(world.tick) ?? other!.transform,
        // He counts from the moment he is out of the door.
        step = parcel.step(world.tick, player.transform),
        she = { x: player.transform.x + (step?.x ?? 0), z: player.transform.z + (step?.z ?? 0) },
        out = other && (!other.hidden || deferred(other)) && here.z > doorZ + 0.45;
      for (const [name, who, high] of [['she', she, 1.2], ['the other', out || age > 0 ? here : undefined, 1.27]] as const) {
        if (!who) continue;
        point = new Vector3(who.x, floor + high, who.z);
        const seen = !walls.occludesSegment(lens, point) && !behindPlants(lens, point),
          { x: px, y: py, z: pz } = point.project(view.camera);
        if (!seen) faults.push(`${size}: ${name} hidden`);
        else if (Math.abs(px) > 0.92 || Math.abs(py) > 0.92 || pz > 1) faults.push(`${size}: ${name} out of the picture`);
      }
    }
    if (taken.at(-1) !== size) taken.push(size);
  }
  world.dispose();
  // On the way he may pass behind a post or the edge of the door for a tenth of a second.
  const often = (f: string) => faults.filter(g => g === f).length,
    passing = (f: string) => /^(wide|two): the other hidden/.test(f) && often(f) <= 7;
  return { faults: [...new Set(faults)].filter(f => !passing(f)).map(f => `${f} (${often(f)} ticks)`), sizes: taken };
}

/** Places looked at, both sides together. */
const seen = new Map<string, number>();
for (const [anchor, sizes] of [
  ['parcel-counter', ['wide', 'two', 'detail', 'shoulder']],
  ['lab-door', ['wide', 'two', 'detail', 'close', 'shoulder']],
] as const)
  for (const [side, from] of [
    ['left', -1.75],
    ['right', 0.25],
  ] as const)
    test(`both people are in the picture and unhidden wherever she stands: ${anchor}, ${side}`, async () => {
      const wrong: string[] = [];
      let places = 0;
      for (let dx = from; dx < from + 1.76; dx += 0.5)
        for (let dz = -1.75; dz <= 1.76; dz += 0.5) {
          if (Math.hypot(dx, dz) > 1.95) continue;
          const film = await play(anchor, dx, dz);
          if (!film) continue;
          places++;
          if (film.faults.length || film.sizes.join() !== sizes.join()) wrong.push(`${dx},${dz}: ${film.sizes.join()} ${film.faults.join('; ')}`);
        }
      seen.set(anchor, (seen.get(anchor) ?? 0) + places);
      if (side === 'right') expect(seen.get(anchor)).toBeGreaterThan(10);
      expect(wrong).toEqual([]);
    });

test('the Annex alarm lights the rim and leaves the centre of the sign clear', () => {
  const lights = entranceLights();
  const bvh = new MeshBVH(lights);
  const hit = (x: number) => bvh.raycastFirst(new Ray(new Vector3(x, 3.31, 4), new Vector3(0, 0, -1)), DoubleSide);
  expect(hit(-2.21)).toBeNull();
  expect(hit(-2.01)).toBeTruthy();
  lights.dispose();
});

test('the clerk stays in the picture although the dog stands beside her way, out and back', async () => {
  const { world, mission } = await loadMission('L1', 1),
    at = mission.def.anchors['parcel-counter'],
    player = world.entities.get(1)!,
    dog = [...world.entities.iterate()].find(e => e.companion)!,
    l1 = mission.state.l1!;
  Object.assign(player.transform, { x: at.x - 1.5, z: at.z - 0.6 });
  Object.assign(dog.transform, { x: at.x - 0.7, z: at.z - 0.3 });
  let blocked = 0,
    out = false;
  for (let k = 0; k < 700; k++) {
    world.applyInput({ ...emptyInput(), interact: !l1.beat }, 'keyboard');
    world.update();
    const clerk = l1.clerkId ? world.entities.get(l1.clerkId) : undefined;
    if (!clerk?.civilian?.story) continue;
    out ||= !clerk.hidden;
    if (out && clerk.hidden) {
      expect(deferred(clerk)).toBe(true);
      blocked++;
    }
  }
  // Otherwise this test says nothing.
  expect(blocked).toBeGreaterThan(30);
  // Her way ends behind the door: nobody is left standing there.
  expect([...world.entities.iterate()].filter(deferred)).toEqual([]);
  world.dispose();
}, 60_000);
