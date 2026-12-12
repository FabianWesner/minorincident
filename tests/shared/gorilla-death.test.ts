import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { assetView } from '../../src/assets/viewTraits';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { packCrowdParts } from '../../src/render/assets/crowdParts';
import { framesPerClip, infectedClips } from '../../src/render/characters/crowdClipNames';
import { repairDeathPoses } from '../../src/render/characters/deathPose';

const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
function delivered(model: string, lod: string) {
  const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
  const bake = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  packCrowdParts(bake.geometry);
  return bake;
}

// g-l8-corpses (QA 12-12: "the gorilla reads as a dark blob"): the knuckle-walking gorilla lies face down with its long
// arms flung out and its silver back up, instead of the human fall folding its limbs under a dark lump.
test('gorilla corpse lies face down with its arms laid out wide', () => {
  expect(assetView('inf.gorilla')?.proneDeath).toBe(true);
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const { clip, geometry } = delivered('inf.gorilla', lod);
    expect(repairDeathPoses(clip, geometry, { prone: true }), `${lod}: repaired`).toBe(true);
    const P = clip.parts.length;
    for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
      const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
      const at = (name: string) =>
        new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.matrices, (frame * P + clip.parts.indexOf(name)) * 16));
      const hip = at('hip'),
        head = at('head');
      // Spine along the floor, head ahead of the hip.
      expect(Math.hypot(head.x - hip.x, head.z - hip.z), `${lod} ${death}: lying spine`).toBeGreaterThan(0.6);
      expect(Math.abs(head.y - hip.y), `${lod} ${death}: head beside the hip height`).toBeLessThan(0.4);
      // Both hands far out to the sides of the spine (the arms read apart from the body).
      const spine = new Vector3(head.x - hip.x, 0, head.z - hip.z).normalize();
      for (const hand of ['handL', 'handR']) {
        const offset = at(hand).sub(hip);
        const lateral = Math.abs(offset.x * spine.z - offset.z * spine.x);
        expect(lateral, `${lod} ${death} ${hand}: arm laid out`).toBeGreaterThan(0.8);
      }
    }
  }
});

test('hunched rigs without a prone death keep their own fall (crawler rule)', () => {
  // The monkey shares the gorilla rig but keeps its authored fall; only a declared prone body is laid out.
  expect(assetView('inf.monkey')?.proneDeath).toBeUndefined();
  const { clip, geometry } = delivered('inf.monkey', 'lod2');
  expect(repairDeathPoses(clip, geometry, { prone: false })).toBe(false);
});
