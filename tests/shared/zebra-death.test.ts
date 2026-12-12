import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Quaternion } from 'three';
import { expect, test } from 'vitest';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { framesPerClip, infectedClips } from '../../src/render/characters/crowdClipNames';

const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
const knees = { legFL: 'foreArmL', legFR: 'foreArmR', legBL: 'shinL', legBR: 'shinR' } as const;
/** World rotation of every part in the frozen last frame of a delivered death clip. */
function frozen(model: string, lod: string, death: (typeof infectedClips)[number]) {
  const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
  const { clip } = decodeCivilianBake(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const offset = (infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1) * clip.parts.length * 16;
  return (name: string) => {
    const part = clip.parts.indexOf(name);
    const matrix = new Matrix4().fromArray(clip.matrices, offset + part * 16).multiply(new Matrix4().fromArray(clip.binds!, part * 16));
    return new Quaternion().setFromRotationMatrix(matrix);
  };
}
const degrees = (a: Quaternion, b: Quaternion) => (a.angleTo(b) * 180) / Math.PI;

test('zebra delivered death keeps legs and neck beside the whole-body side fall', () => {
  for (const model of ['inf.zebra', 'amb.zebra'])
    for (const lod of ['lod0', 'lod1', 'lod2'])
      for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
        const rotation = frozen(model, lod, death),
          body = rotation('body');
        expect(body.angleTo(new Quaternion()), `${model} ${lod} ${death}: whole animal lies on side`).toBeCloseTo(Math.PI / 2, 4);
        expect(degrees(body, rotation('head')), `${model} ${lod} ${death}: no folded neck`).toBeLessThan(15);
        // Legs reach forward/back from the hip and shoulder, never across the body.
        for (const leg of Object.keys(knees))
          expect(degrees(body, rotation(leg)), `${model} ${lod} ${death} ${leg}: no crossed leg`).toBeLessThan(30);
      }
});

// g-l8-corpses (QA 12-12: "the four legs are straight, parallel and evenly spaced, like a comb"): every settled
// four-legged corpse folds its knees by clearly different amounts, and the three corpse poses differ from each other.
test('four-legged corpses settle with varied knee bends, not a comb', () => {
  for (const model of ['inf.zebra', 'amb.zebra', 'inf.lion', 'inf.lioness', 'inf.elephant'])
    for (const lod of ['lod0', 'lod1', 'lod2']) {
      const arrangements: string[] = [];
      for (const death of ['death-back', 'death-side', 'death-crumple'] as const) {
        const rotation = frozen(model, lod, death);
        const bends = Object.entries(knees).map(([leg, knee]) => degrees(rotation(leg), rotation(knee)));
        expect(Math.max(...bends) - Math.min(...bends), `${model} ${lod} ${death}: knee bends ${bends.map(Math.round)}`).toBeGreaterThan(
          20,
        );
        expect(bends.filter(bend => bend > 20).length, `${model} ${lod} ${death}: bent knees`).toBeGreaterThanOrEqual(2);
        for (const bend of bends) expect(bend, `${model} ${lod} ${death}: knee stays within its fold`).toBeLessThan(75);
        arrangements.push(bends.map(Math.round).join(','));
      }
      expect(new Set(arrangements).size, `${model} ${lod}: three distinct corpse arrangements`).toBe(3);
    }
});
