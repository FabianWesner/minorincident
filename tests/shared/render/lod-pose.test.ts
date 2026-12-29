import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { falls } from '../../../src/render/characters/fallGround';
import { framesPerClip, infectedClips } from '../../../src/render/characters/crowdClipNames';
import { deliveredFigure } from '../../../tools/build/deliveredFigure';

// tools/figurebench/lodPose.ts measures all figures. These had the largest jumps: up to 1.75 m.
test.each(['inf.common-worker', 'inf.mega-alpha', 'inf.nurse', 'inf.gorilla', 'npc.lab-tech-a'])('%s lies the same way at every detail level', id => {
  const near = deliveredFigure(id, 'lod0'),
    { parts } = near.clip,
    bind = new Matrix4(),
    [a, b] = [new Vector3(), new Vector3()];
  for (const lod of ['lod1', 'lod2']) {
    const far = deliveredFigure(id, lod, near);
    expect(far.clip.parts).toEqual(parts);
    expect(far.clip.binds).toEqual(near.clip.binds);
    expect(far.strideScale).toBe(near.strideScale);
    let gap = 0;
    for (const name of falls)
      for (let f = 0; f < framesPerClip; f++)
        for (let part = 0; part < parts.length; part++) {
          const at = ((infectedClips.indexOf(name) * framesPerClip + f) * parts.length + part) * 16;
          // A point well away from the joint shows a turn as well as a shift.
          a.set(0.2, 0.2, 0.2).applyMatrix4(bind.fromArray(near.clip.matrices, at));
          b.set(0.2, 0.2, 0.2).applyMatrix4(bind.fromArray(far.clip.matrices, at));
          gap = Math.max(gap, a.distanceTo(b));
        }
    expect(gap, lod).toBeLessThan(0.03);
    far.geometry.dispose();
  }
  near.geometry.dispose();
});
