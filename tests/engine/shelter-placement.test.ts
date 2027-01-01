import { MeshoptDecoder } from 'meshoptimizer';
import { readFile } from 'node:fs/promises';
import { Box3, Mesh, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, test } from 'vitest';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { deckGeometry } from '../../src/levels/L6/views/camp';
import { LampPowerView } from '../../src/render/lighting/LampPowerView';
import { anchorsFor, placedLightId } from '../../src/data/placedLights';
import { cot, restBays, ShelterMark } from '../../src/levels/L6/views/shelter';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { missionControls } from '../../src/sim/missions/controls';
import { preset } from '../../src/sim/progression/Campaign';
import { loadLevel } from '../../tools/sim-runner/load';

// Resolve broad-phase hits against the actual surface. A checkpoint's open
// lane and the space under a tree crown are both valid standing positions.
async function surfaces(asset: string, street: boolean) {
  const file = manifest.find(entry => entry.id === asset)!.glb!;
  const bytes = await readFile(file);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
  // On the street its gate stands open (DistrictMechanisms.northgate).
  if (street) scene.getObjectByName('exitGate')?.rotateY(Math.PI * 0.55);
  scene.updateMatrixWorld();
  const triangles: Triangle[] = [];
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const { index, attributes } = node.geometry;
    const vertex = (i: number) =>
      new Vector3().fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    for (let i = 0; i < (index?.count ?? attributes.position.count); i += 3)
      triangles.push(new Triangle(vertex(i), vertex(i + 1), vertex(i + 2)));
  });
  return triangles;
}

function checkDecks(world: Awaited<ReturnType<typeof loadLevel>>, replaced?: readonly string[]) {
  const lenses = new Map<number, Box3>();

  const lamps = new LampPowerView();
  const deck = deckGeometry(world, lamps);
  const { position, lampAddress } = deck.attributes;
  const district = world.systems.districts!.districts[0];
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const address = lampAddress.getX(i);
    if (!address) continue;
    if (!lenses.has(address)) lenses.set(address, new Box3());
    lenses.get(address)!.expandByPoint(point.fromBufferAttribute(position, i));
  }
  const camps = district.decay.placements.filter(p => p.assetId === 'kit.shelter-camp');
  expect(camps.filter(p => !replaced?.includes(p.id))).toHaveLength(3);
  expect(lenses.size).toBe(6);
  for (const p of camps) {
    if (!replaced?.includes(p.id)) continue;
    const anchors = anchorsFor(p.assetId);
    const base = lamps.base(placedLightId(district.id, district.origin, p.id, anchors[0].name), anchors);
    for (const [i, a] of anchors.entries()) {
      const id = placedLightId(district.id, district.origin, p.id, a.name);
      const lamp = world.systems.lightPower!.lamps.get(id)!;
      expect(lenses.get(base + i)!.containsPoint(point.set(lamp.x, lamp.y, lamp.z))).toBe(true);
    }
    const { min, max } = district.layout.colliders.find(c => c.id === p.id + '/fixed-0')!.aabb;
    for (const x of [min[0], max[0]])
      for (const z of [min[2], max[2]]) {
        const corner = new Vector3(x, max[1], z);
        expect(position.array.some((_, i) => i % 3 === 0 && point.fromBufferAttribute(position, i / 3).distanceTo(corner) < 0.001)).toBe(
          true,
        );
      }
  }
  deck.dispose();
  lamps.dispose();
  return [...lenses.values()];
}

for (const level of ['L6', 'L7', 'L10'] as const)
  test(level + ' resting cast has clear footprints and supported poses', async () => {
    const world = await loadLevel(level, 1, preset(`${level}-default`), 0, { quality: 'low' });
    try {
      missionControls(world).begin();
      if (level === 'L10') world.solids.relocate(world.entities.get(1)!, { x: 1057, z: 66, y: 0 }, 'fixture.hangar', 20, false);
      for (let i = 0; i < 45; i++) world.update();
      const actors = [...world.entities.values()].filter(e => e.civilian && !e.civilian.pet);
      expect(actors.length).toBeGreaterThanOrEqual({ L6: 29, L7: 40, L10: 6 }[level]);
      const replaced = levelConfig(world.level).district.dressedPlacements;
      const lenses = level === 'L6' ? checkDecks(world, replaced) : [];
      const meshes = new Map<string, Triangle[]>();
      const errors: string[] = [];
      const occupied = new Set<number>();
      let seats = 0;
      for (const actor of actors) {
        const mark = new ShelterMark();
        const staged = level === 'L6' ? mark.resolve(actor, world) : undefined;
        const { x, z } = staged ?? actor.transform;
        const clip = actor.civilian!.story?.clip;
        const sleeping = level === 'L6' && clip === 'death-side';
        const sitting = level === 'L6' && clip === 'npc-sit';
        const width = sleeping ? cot.width / 2 : 0.26,
          depth = sleeping ? cot.length / 2 : 0.26;
        if (level === 'L6') {
          for (const lens of lenses)
            if (lens.max.x > x - width && lens.min.x < x + width && lens.max.z > z - depth && lens.min.z < z + depth)
              errors.push(actor.id + ' in lantern');
          if (sitting || sleeping) expect(staged).toBeDefined();
          if (sitting) {
            const id = actor.civilian!.schedule![0].seatProp;
            const bench = world.systems.props!.items.find(item => item.id === id)!;
            bench.pose.p[0] += 0.5;
            expect(mark.resolve(actor, world)!.x).toBeCloseTo(x + 0.5);
            bench.pose.p[0] -= 0.5;
          }
          restBays.forEach(([u, v], i) => {
            if (sleeping && u === x && v === z) occupied.add(i);
            else if (Math.abs(x - u) < width + cot.width / 2 && Math.abs(z - v) < depth + cot.length / 2)
              errors.push(actor.id + ' in cot ' + i);
          });
        }
        for (const district of world.systems.districts!.districts) {
          const dx = x - district.origin[0],
            dz = z - district.origin[1];
          for (const p of district.decay.placements) {
            const { min, max } = p.visualAabb;
            if (replaced?.includes(p.id) || dx + width < min[0] || dx - width > max[0] || dz + depth < min[2] || dz - depth > max[2])
              continue;
            if (sitting && p.assetId === 'prop.bench' && dx > min[0] && dx < max[0] && dz > min[2] && dz < max[2]) {
              seats++;
              continue;
            }
            const [u, y, v] = p.position;
            // The ground under his feet: the group of L7 stands on the plate over the metro shaft, 3.9 m above its stairs.
            const floor = level === 'L6' ? 0.6 : world.systems.districts!.groundHeight(x, z);
            const box = new Box3(
              new Vector3(dx - u - width, floor - y + 0.08, dz - v - depth),
              new Vector3(dx - u + width, floor - y + 1.6, dz - v + depth),
            );
            if (!meshes.has(p.assetId)) meshes.set(p.assetId, await surfaces(p.assetId, level === 'L7'));
            const local = box.getCenter(new Vector3()).applyAxisAngle(new Vector3(0, 1, 0), -p.yaw);
            const scale = new Vector3(...p.scale);
            box.setFromCenterAndSize(local.divide(scale), box.getSize(new Vector3()).divide(scale));
            if (meshes.get(p.assetId)!.some(tri => box.intersectsTriangle(tri))) errors.push(actor.id + ' in ' + p.id);
          }
        }
      }
      expect(errors).toEqual([]);
      if (level === 'L6') {
        expect(seats).toBe(6);
        expect(occupied.size).toBe(restBays.length);
      }
    } finally {
      world.dispose();
    }
  });
