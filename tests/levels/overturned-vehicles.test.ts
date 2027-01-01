import { existsSync } from 'node:fs';
import { Matrix4, Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { variantPath } from '../../src/assets/types';
import { compositions } from '../../src/content/compositions';
import { worldAssets } from '../../src/content/assets/worldDefinitions';
import { onSide } from '../../src/levels/L3/responsePosts';
import { pileAsset, placeWreck, wreckPile } from '../../src/levels/L9/views/L9Props';
import { layOnSide, restOnGround } from '../../src/render/district/parkedContact';
import type { GroundField } from '../../src/render/GroundField';
import { assetIO } from '../../tools/assets/io';
import { renderedGround } from '../helpers/groundGap';
import { layoutsOf, sweepLevels } from '../helpers/placementSweep';

// A tester saw cars on their sides hover over the road in L3. Every vehicle that lies on its side or leans is laid down here as the
// game does it, with the model it draws, on the ground it draws, and each end of it is measured.
const highestGap = 0.03;
const deepest = 0.05;

const io = await assetIO();
const known = new Map<string, Vector3[]>();
async function corners(asset: string, decay?: string): Promise<Vector3[]> {
  const key = `${asset}:${decay}`;
  if (known.has(key)) return known.get(key)!;
  const { glb } = manifest.find(d => d.id === asset)!,
    damaged = decay && variantPath(glb, decay),
    file = damaged && existsSync(damaged) ? damaged : glb,
    out: Vector3[] = [];
  for (const node of (await io.read(file)).getRoot().listNodes()) {
    if (node.getName().startsWith('stump_') || node.getExtras().hidden) continue;
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    for (const part of node.getMesh()?.listPrimitives() ?? []) {
      const at = part.getAttribute('POSITION')!;
      for (let i = 0; i < at.getCount(); i++) out.push(new Vector3().fromArray(at.getElement(i, [0, 0, 0])).applyMatrix4(world));
    }
  }
  known.set(key, out);
  return out;
}

/** Metres between the ground and the lowest corner of its rear half and of its front half. */
function ends(points: Vector3[], pose: Matrix4, height: (x: number, z: number) => number | null): [number, number] {
  const least: [number, number] = [Infinity, Infinity],
    p = new Vector3();
  for (const v of points) {
    p.copy(v).applyMatrix4(pose);
    const ground = height(p.x, p.z);
    if (ground !== null) least[+(v.x > 0)] = Math.min(least[+(v.x > 0)], p.y - ground);
  }
  return least;
}

test('every vehicle on its side touches the ground with both ends and sinks into nothing', async () => {
  const lying: string[] = [],
    wrong: string[] = [];
  for (const level of sweepLevels) {
    const { tier, districts } = compositions[level];
    for (const [i, layout] of layoutsOf(level).entries()) {
      const { origin } = districts[i],
        cars = layout.placements.filter(
          p => level === 'L3' && onSide.includes(`${layout.district}/${p.id}`) && p.minTier <= tier && p.maxTier >= tier,
        );
      if (!cars.length) continue;
      const ground = await renderedGround(layout, tier, origin, level);
      for (const p of cars) {
        const ref = new Object3D();
        ref.position.fromArray(p.position);
        ref.rotation.y = p.yaw;
        ref.scale.fromArray(p.scale);
        // The same height field, asked by the same two steps as in DistrictBuild.
        const field = { height: (x: number, z: number, ceiling = 1) => ground.height(x, z, ceiling) } as GroundField;
        restOnGround(field, ref, p.assetId, origin);
        const floor = ref.position.y;
        layOnSide(field, ref, p.assetId, origin);
        ref.position.x += origin[0];
        ref.position.z += origin[1];
        ref.updateMatrixWorld(true);
        const gaps = ends(await corners(p.assetId, p.decay), ref.matrixWorld, (x, z) => ground.height(x, z, floor + 0.3));
        lying.push(p.id);
        if (gaps.some(g => g > highestGap || g < -deepest)) wrong.push(`${level} ${p.id} ${p.assetId}: ${gaps.map(g => (g * 100).toFixed(1)).join(' and ')} cm`);
      }
    }
  }
  expect(lying).toHaveLength(onSide.length);
  expect(wrong).toEqual([]);
}, 180_000);

test('no level tips a vehicle model whose own pose is not on the ground', async () => {
  const wrong: string[] = [];
  const drawn = new Set<string>();
  for (const level of sweepLevels)
    for (const layout of layoutsOf(level))
      for (const p of layout.placements)
        if (p.decay && worldAssets[p.assetId]?.category === 'vehicle' && manifest.some(d => d.id === p.assetId)) drawn.add(`${p.assetId}:${p.decay}`);
  for (const key of drawn) {
    const [asset, decay] = key.split(':'),
      points = await corners(asset, decay),
      gaps = ends(points, new Matrix4(), () => 0);
    if (gaps.some(g => g > highestGap || g < -deepest)) wrong.push(`${key}: ${gaps.map(g => (g * 100).toFixed(1)).join(' and ')} cm`);
  }
  expect(drawn.size).toBeGreaterThan(8);
  expect(wrong).toEqual([]);
}, 180_000);

test('the crushed cars around the jump of the pile lie on the ground', async () => {
  const wrong: string[] = [],
    size = manifest.find(d => d.id === pileAsset)!.dimensions;
  for (const car of wreckPile) {
    const wreck = new Object3D();
    placeWreck(wreck, size, car.dx, car.dz, car);
    wreck.updateMatrixWorld(true);
    const gaps = ends(await corners(pileAsset, 'wrecked'), wreck.matrixWorld, () => 0);
    if (gaps.some(g => g > highestGap || g < -deepest)) wrong.push(`${car.dx}: ${gaps.map(g => (g * 100).toFixed(1)).join(' and ')} cm`);
  }
  expect(wreckPile.some(w => w.onSide)).toBe(true);
  expect(wrong).toEqual([]);
});
