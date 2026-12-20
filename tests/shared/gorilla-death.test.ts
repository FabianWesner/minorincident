import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { assetView } from '../../src/assets/viewTraits';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { packCrowdParts } from '../../src/render/assets/crowdParts';
import { framesPerClip, infectedClips } from '../../src/render/characters/crowdClipNames';
import { repairDeathPoses } from '../../src/render/characters/deathPose';
import { posedGeometry } from '../../src/render/characters/posedGeometry';

const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
function delivered(model: string, lod: string) {
  const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
  const bake = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  packCrowdParts(bake.geometry);
  return bake;
}

test.each([
  ['inf.gorilla', 1],
  ['inf.monkey', 0.55],
] as const)('%s settles prone with arms laid out wide', (model, size) => {
  expect(assetView(model)?.proneDeath).toBe(true);
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const { clip, geometry } = delivered(model, lod);
    expect(repairDeathPoses(clip, geometry, { prone: true }), `${lod}: repaired`).toBe(true);
    const P = clip.parts.length;
    for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
      const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
      const at = (name: string) =>
        new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.matrices, (frame * P + clip.parts.indexOf(name)) * 16));
      const hip = at('hip'),
        head = at('head');
      // Spine along the floor, head ahead of the hip.
      expect(Math.hypot(head.x - hip.x, head.z - hip.z), `${lod} ${death}: lying spine`).toBeGreaterThan(0.6 * size);
      expect(Math.abs(head.y - hip.y), `${lod} ${death}: head beside the hip height`).toBeLessThan(0.4 * size);
      // Both hands far out to the sides of the spine (the arms read apart from the body).
      const spine = new Vector3(head.x - hip.x, 0, head.z - hip.z).normalize();
      for (const hand of ['handL', 'handR']) {
        const offset = at(hand).sub(hip);
        const lateral = Math.abs(offset.x * spine.z - offset.z * spine.x);
        expect(lateral, `${lod} ${death} ${hand}: arm laid out`).toBeGreaterThan(0.8 * size);
      }
    }
  }
});

test('hunched rigs without a prone death keep their own fall (crawler rule)', () => {
  // Opting out of a prone pose still preserves the authored fall.
  const { clip, geometry } = delivered('inf.monkey', 'lod2');
  expect(repairDeathPoses(clip, geometry, { prone: false })).toBe(false);
});

test.each(['inf.alpha', 'inf.mega-alpha', 'inf.mega-alpha-ashen', 'inf.mega-alpha-ember'])(
  '%s rests with its boots apart and each sole wider than it is tall',
  model => {
    const { clip, geometry } = delivered(model, 'lod0');
    expect(repairDeathPoses(clip, geometry, { prone: true })).toBe(true);
    const frame = (infectedClips.indexOf('death-back') + 1) * framesPerClip - 1;
    const corpse = posedGeometry(geometry, clip, frame, [], false);
    const { position, _parts } = corpse.attributes;
    for (const foot of ['footL', 'footR']) {
      const joint = clip.parts.indexOf(foot);
      const min = new Vector3(Infinity, Infinity, Infinity),
        max = min.clone().negate();
      for (let i = 0; i < position.count; i++) {
        if (_parts.getX(i) !== joint) continue;
        const point = new Vector3().fromBufferAttribute(position, i);
        min.min(point);
        max.max(point);
      }
      expect(max.z - min.z).toBeGreaterThan(max.y - min.y);
      expect(foot === 'footL' ? min.z : -max.z).toBeGreaterThan(0);
      expect(min.y).toBeGreaterThan(-0.001);
      expect(min.y).toBeLessThan(0.05);
    }
    corpse.dispose();
    geometry.dispose();
  },
);
