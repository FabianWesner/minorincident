import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Quaternion } from 'three';
import { expect, test } from 'vitest';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { framesPerClip, infectedClips } from '../../src/render/characters/crowdClipNames';

test('zebra delivered death keeps legs and neck beside the whole-body side fall', () => {
  const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
  for (const model of ['inf.zebra', 'amb.zebra']) {
    for (const lod of ['lod0', 'lod1', 'lod2']) {
      const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
      const { clip } = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
        const offset = (infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1) * clip.parts.length * 16;
        const rotation = (name: string) => {
          const part = clip.parts.indexOf(name);
          const matrix = new Matrix4().fromArray(clip.matrices, offset + part * 16).multiply(new Matrix4().fromArray(clip.binds!, part * 16));
          return new Quaternion().setFromRotationMatrix(matrix);
        };
        const body = rotation('body');
        expect(body.angleTo(new Quaternion()), `${model} ${lod} ${death}: whole animal lies on side`).toBeCloseTo(Math.PI / 2, 4);
        for (const part of ['head', 'legFL', 'legFR', 'legBL', 'legBR'])
          expect(body.angleTo(rotation(part)), `${model} ${lod} ${death} ${part}: no folded neck or crossed leg`).toBeLessThan(Math.PI / 12);
      }
    }
  }
});
