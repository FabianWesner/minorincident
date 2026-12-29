import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three';
import { expect, test } from 'vitest';
import { corpseLod, crowdLod, portraitPixels, proneBodyPixels } from '../../../src/render/lodPolicy';
import { PickBodies } from '../../../src/render/characters/PickBodies';
import { CrowdPosePalette } from '../../../src/render/characters/CrowdPosePalette';

test('packed pose support follows four influences, removed parts, hidden gear and instance motion', () => {
  const bodies = new PickBodies(),
    geometry = new BufferGeometry();
  const parts = ['root', 'left', 'right', 'torso'];
  const matrices = [
    new Matrix4(),
    new Matrix4().makeTranslation(4, 0, 0),
    new Matrix4().makeTranslation(0, 8, 0),
    new Matrix4().makeTranslation(0, 0, 16),
  ].flatMap(m => m.elements);
  const palette = new CrowdPosePalette(
    { parts, frames: 1, duration: 1, matrices, binds: new Float32Array(parts.flatMap(() => new Matrix4().elements)) },
    1,
  );
  const packed = 1 + 32 * 2 + 1024 * 3;
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 1, 1, 0, 7, 0, 0, 90, 0, 0, 70, 0], 3));
  geometry.setAttribute('_parts', new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1024, 0, 0, 2, 0], 4));
  geometry.setAttribute(
    '_skin',
    new Float32BufferAttribute([0, 0, 0, 0, packed, 0.25, 0.25, 0.125, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0], 4),
  );
  try {
    for (const [x, mask] of [
      [0, 0],
      [0, 2],
      [5, 2],
      [-1, 0],
    ]) {
      bodies.begin();
      bodies.add(3, new Matrix4().makeTranslation(x, 0, 0), palette, 0, 0, 1, geometry, mask);
      const bounds = bodies.bounds(3, new Box3())!;
      expect(bounds.min.toArray()).toEqual([x, 0, 0]);
      expect(bounds.max.toArray()).toEqual([x + (mask ? 1 : 4), mask ? 3 : 7, 3]);
      const camera = new Matrix4().makeRotationZ(Math.PI / 2);
      expect(bodies.top(3, camera)).toBeCloseTo(bounds.max.x);
      expect(bodies.top(3, new Matrix4())).toBe(bounds.max.y);
      // The eye plane cuts this body. Reusing the full mesh must respect mask and instance changes.
      const through = new Matrix4();
      through.elements[11] = 1;
      through.elements[15] = -1;
      const projected = bodies.bounds(3, new Box3(), through)!;
      expect(projected.max.y).toBeCloseTo(1.5);
      expect(bodies.top(3, through)).toBeCloseTo(projected.max.y);
      expect(bodies.bounds(3, new Box3(), camera)!.max.y).toBeCloseTo(bounds.max.x);
    }
  } finally {
    palette.texture.dispose();
    geometry.dispose();
  }
});

test('instance palette publishes the displayed joints and inverse binds through a slot change', () => {
  const bind = new Matrix4().makeTranslation(-1, 0, 0);
  const clip = {
    parts: ['root'],
    frames: 3,
    duration: 1,
    matrices: [0, 1, 2].flatMap(x => new Matrix4().makeTranslation(x, 0, 0).elements),
    binds: new Float32Array(bind.elements),
  };
  const poses = new CrowdPosePalette(clip, 2);
  try {
    const [from] = poses.sample(3, 'idle', 0, 0);
    const solved = poses.correct(3, 2, from, 1, data => {
      data[13] = 5;
    });
    for (const slot of [1, 0]) {
      poses.publish(slot, solved, from, 1);
      poses.publish(1 - slot, 1.5, from, 0.5);
      poses.submit(2);
      const data = poses.texture.image.data!;
      expect(new Matrix4().fromArray(data, 16 * slot)).toEqual(poses.part(solved, from, 1, 0, new Matrix4()));
      expect(new Matrix4().fromArray(data, 16 * (1 - slot))).toEqual(poses.part(1.5, from, 0.5, 0, new Matrix4()));
      expect(new Matrix4().fromArray(data, 16 * poses.bindRow)).toEqual(bind);
    }
  } finally {
    poses.texture.dispose();
  }
});

test('settled bodies keep comparable detail at equal apparent sizes, including the exit margin', () => {
  expect(corpseLod(20, 'lod2')).toBe('lod2');
  expect(corpseLod(20, 'lod2', 3)).toBe('lod1');
  expect(corpseLod(28, 'lod1', 3)).toBe('lod1');
  expect(corpseLod(31, 'lod1', 3)).toBe('lod2');
});

test('close crawling bodies qualify for the foreground even from the coarsest band at wide zoom', () => {
  const close = proneBodyPixels(20, 3.36);
  expect(crowdLod(close, 'lod2')).toBe('lod1');
  expect(close).toBeGreaterThan(portraitPixels.enter);
  expect(proneBodyPixels(20, 12)).toBe(20);
  expect(proneBodyPixels(180, 3)).toBe(180);
});
