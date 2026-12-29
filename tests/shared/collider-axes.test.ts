// Collider axis guard (PO 12-15, L6: "I can walk through the wall"). The physics bake once guessed each collision box's
// axis order from the asset's whole size; walls, columns and steps smaller than the asset on every axis tied and came out
// with height and depth swapped. Every shipped box must now agree with its source geometry.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import sources from '../../assets/collision/catalogue.json' with { type: 'json' };
import physicsAssets from '../../src/data/physicsAssets';
import {
  colliderBox,
  colliderNodes,
  glbJson,
  meshBounds,
  overflow,
  resolveConvention,
  worldMatrices,
  type GltfJson,
} from '../../tools/assets/collider-axes';

const assets = Object.entries(sources.physics).map(([id, path]) => ({ id, json: glbJson(readFileSync(path)) }));
const shipped = (id: string) => (physicsAssets as Record<string, { boxes: { min: number[]; max: number[] }[] }>)[id].boxes;

describe('collision boxes follow their source geometry', () => {
  test('every shipped col: box stays inside its delivered mesh bounds, under one convention per asset', () => {
    const offenders: string[] = [];
    for (const { id, json } of assets) {
      const nodes = colliderNodes(json);
      if (!nodes.length) continue;
      const worlds = worldMatrices(json),
        mesh = meshBounds(json, worlds)!,
        { convention } = resolveConvention(json, worlds);
      nodes.forEach((node, i) => {
        const box = shipped(id)[i],
          expected = colliderBox(json, worlds, node, convention);
        if (!box || [0, 1, 2].some(a => Math.abs(box.min[a] - expected.min[a]) > 1e-6 || Math.abs(box.max[a] - expected.max[a]) > 1e-6))
          offenders.push(`${id} ${json.nodes[node].name}: shipped box is not the ${convention}-convention box (stale physicsAssets?)`);
        else if (overflow(expected, mesh) > 0)
          offenders.push(`${id} ${json.nodes[node].name}: leaves the mesh by ${overflow(expected, mesh).toFixed(2)} m`);
      });
    }
    expect(offenders).toEqual([]);
  });

  test('L6 station: columns stand 4.4 m tall and the back-wall piers are walls, not slabs at head height', () => {
    const boxes = shipped('int.metro-station');
    const json = assets.find(a => a.id === 'int.metro-station')!.json;
    const named = (prefix: string) =>
      colliderNodes(json).flatMap((node, i) => (json.nodes[node].name!.startsWith(prefix) ? [boxes[i]] : []));
    const columns = named('col:platformColumn');
    expect(columns.length).toBeGreaterThan(0);
    for (const c of columns) {
      expect(c.max[1] - c.min[1]).toBeCloseTo(4.4, 3);
      expect(c.max[0] - c.min[0]).toBeCloseTo(0.7, 3);
    }
    // Every Blender-authored box keeps its tallest authored side (size[2], Blender Z) vertical.
    for (const node of colliderNodes(json)) {
      const size = json.nodes[node].extras!.size as number[],
        box = boxes[colliderNodes(json).indexOf(node)];
      expect(box.max[1] - box.min[1], json.nodes[node].name).toBeCloseTo(size[2], 3);
    }
  });

  test('a tie (box smaller than the asset on every axis) resolves by the asset convention, not by the box', () => {
    // Synthetic asset: a 10 x 6 x 10 m hall (Blender-authored floor decides the convention) and a 0.7 x 0.7 x 4.4 column.
    const json: GltfJson = {
      nodes: [
        { name: 'hall', mesh: 0 },
        { name: 'col:floor', translation: [0, 0.3, 0], extras: { collider: 'cuboid', size: [10, 10, 0.6] } },
        { name: 'col:column', translation: [2, 2.8, 2], extras: { collider: 'cuboid', size: [0.7, 0.7, 4.4] } },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ min: [-5, 0, -5], max: [5, 6, 5], componentType: 5126 }],
    };
    const worlds = worldMatrices(json);
    expect(resolveConvention(json, worlds)).toMatchObject({ convention: 'blender', reason: 'bounds' });
    const column = colliderBox(json, worlds, 2, 'blender');
    expect(column.min[1]).toBeCloseTo(0.6, 6);
    expect(column.max[1]).toBeCloseTo(5, 6);
    // Parent transforms apply: the same hall under a 0.5 scale node halves the column.
    const scaled: GltfJson = { ...json, nodes: [{ name: 'root', scale: [0.5, 0.5, 0.5], children: [1, 2, 3] }, ...json.nodes] };
    const w2 = worldMatrices(scaled);
    expect(colliderBox(scaled, w2, 3, 'blender').max[1]).toBeCloseTo(2.5, 6);
  });

  test('props authored in glTF order without the space flag still resolve to glTF (fire extinguisher, smoke grenade)', () => {
    for (const id of ['prop.fire-extinguisher', 'thr.smoke-grenade', 'prop.package-courier'])
      expect(resolveConvention(assets.find(a => a.id === id)!.json).convention, id).toBe('gltf');
  });

  test('default-resolved assets whose boxes rest on y 0 only in glTF order are flagged, not flipped (jeep, police sedan)', () => {
    for (const id of ['veh.jeep-red', 'veh.police-sedan']) {
      const evidence = resolveConvention(assets.find(a => a.id === id)!.json);
      expect(evidence, id).toMatchObject({ convention: 'blender', reason: 'default' });
      expect(evidence.warning, id).toMatch(/rest on y 0 only in glTF order/);
    }
  });
});
