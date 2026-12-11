import { describe, expect, test } from 'vitest';
import { Document, NodeIO } from '@gltf-transform/core';
import { glbDifference, layoutDifference } from '../../tools/layouts/equivalent';

/** Two triangles (one quad) in the given face order, optionally with one corner moved. */
async function quad(order: number[][], shift = 0): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1 + shift]);
  const primitive = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(order.flat())).setBuffer(buffer))
    .setMaterial(doc.createMaterial('pal_denim'));
  const node = doc.createNode('pal_denim').setMesh(doc.createMesh().addPrimitive(primitive));
  doc.createScene().addChild(node);
  return new NodeIO().writeBinary(doc);
}

describe('layouts:check decoded equivalence', () => {
  test('the same triangles in another face order and start corner are equivalent', async () => {
    const a = await quad([
      [0, 1, 2],
      [0, 2, 3],
    ]);
    const b = await quad([
      [2, 3, 0],
      [1, 2, 0],
    ]);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(await glbDifference(a, b)).toBeNull();
  });
  test('a moved vertex or a flipped winding is a difference', async () => {
    const a = await quad([
      [0, 1, 2],
      [0, 2, 3],
    ]);
    expect(
      await glbDifference(
        a,
        await quad(
          [
            [0, 1, 2],
            [0, 2, 3],
          ],
          0.5,
        ),
      ),
    ).toMatch(/node pal_denim/);
    expect(
      await glbDifference(
        a,
        await quad([
          [0, 2, 1],
          [0, 2, 3],
        ]),
      ),
    ).toMatch(/node pal_denim/);
  });
  test('layout.json is equivalent only when everything but geometryHash matches', () => {
    const json = (value: object) => Buffer.from(JSON.stringify(value));
    expect(layoutDifference(json({ geometryHash: 'a', placements: [1] }), json({ geometryHash: 'b', placements: [1] }))).toBeNull();
    expect(layoutDifference(json({ geometryHash: 'a', placements: [1] }), json({ geometryHash: 'a', placements: [2] }))).toMatch(
      /placements/,
    );
  });
});
