import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3, Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { packCrowdParts } from '../../src/render/assets/crowdParts';
import { framesPerClip, infectedClips } from '../../src/render/characters/crowdClipNames';
import { repairDeathPoses } from '../../src/render/characters/deathPose';
import { fitFigure } from '../../src/render/characters/fitFigure';
import { deliveredFigure } from '../../tools/build/deliveredFigure';
import { posedGeometry } from '../../src/render/characters/posedGeometry';

const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
function delivered(model: string, lod: string, packed = true) {
  const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
  const bake = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  if (packed) packCrowdParts(bake.geometry);
  return bake;
}

test.each([
  ['inf.gorilla', 1],
  ['inf.monkey', 0.55],
] as const)('%s comes to lie stretched out with its arms apart from the body', (model, size) => {
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const { geometry, clip } = deliveredFigure(model, lod);
    geometry.computeBoundingBox();
    const standing = geometry.boundingBox!.max.y - geometry.boundingBox!.min.y;
    for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
      const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1,
        label = `${lod} ${death}`;
      const at = (name: string) =>
        new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.matrices, (frame * clip.parts.length + clip.parts.indexOf(name)) * 16));
      const hip = at('hip'),
        head = at('head');
      // Spine along the floor, head ahead of the hip.
      expect(Math.hypot(head.x - hip.x, head.z - hip.z), `${label}: lying spine`).toBeGreaterThan(0.6 * size);
      expect(Math.abs(head.y - hip.y), `${label}: head beside the hip height`).toBeLessThan(0.4 * size);
      // On the back and on the belly both hands lie far out to the sides of the spine. On the flank one arm lies under the body
      // and the upper one falls out ahead of it.
      const spine = new Vector3(head.x - hip.x, 0, head.z - hip.z).normalize();
      const out = ['handL', 'handR'].map(hand => {
        const offset = at(hand).sub(hip);
        return Math.abs(offset.x * spine.z - offset.z * spine.x);
      });
      expect(Math.max(...out), `${label}: arm laid out`).toBeGreaterThan(0.74 * size);
      if (death !== 'death-side') expect(Math.min(...out), `${label}: other arm laid out`).toBeGreaterThan(0.65 * size);
      const corpse = posedGeometry(geometry, clip, frame, [], false);
      corpse.computeBoundingBox();
      const { min, max } = corpse.boundingBox!;
      expect(Math.abs(min.y), `${label}: on the road`).toBeLessThan(0.02);
      expect(max.y, `${label}: lying`).toBeLessThan(0.77 * standing);
      corpse.dispose();
    }
    geometry.dispose();
  }
});

test('hunched rigs without a prone death keep their own fall (crawler rule)', () => {
  // Opting out of a prone pose still preserves the authored fall.
  const { clip, geometry } = delivered('inf.monkey', 'lod2');
  expect(repairDeathPoses(clip, geometry, { prone: false })).toBe(false);
});

test.each(['inf.alpha', 'inf.mega-alpha', 'inf.mega-alpha-ashen', 'inf.mega-alpha-ember'])(
  '%s rests on his back with the boots apart, heels down and toes up',
  model => {
    const { geometry, clip } = fitFigure(delivered(model, 'lod0', false), model);
    const frame = (infectedClips.indexOf('death-back') + 1) * framesPerClip - 1;
    const corpse = posedGeometry(geometry, clip, frame, [], false);
    const { position, _parts } = corpse.attributes;
    for (const foot of ['footL', 'footR']) {
      const joint = clip.parts.indexOf(foot);
      const box = new Box3();
      for (let i = 0; i < position.count; i++)
        if (_parts.getX(i) === joint) box.expandByPoint(new Vector3().fromBufferAttribute(position, i));
      // Each boot keeps to its own side of the body, clear of the other one.
      expect(foot === 'footL' ? -box.max.z : box.min.z).toBeGreaterThan(0.04);
      expect(box.min.y).toBeGreaterThan(-0.001);
      expect(box.min.y).toBeLessThan(0.05);
      // A boot that stands on its sole or lies on its side would still look like walking.
      const turn = new Matrix4()
        .fromArray(clip.matrices, (frame * clip.parts.length + joint) * 16)
        .multiply(new Matrix4().fromArray(clip.binds!, joint * 16));
      expect(new Vector3(1, 0, 0).transformDirection(turn).y).toBeGreaterThan(0.9);
      expect(Math.abs(new Vector3(0, 1, 0).transformDirection(turn).y)).toBeLessThan(0.45);
    }
    corpse.dispose();
    geometry.dispose();
  },
);
