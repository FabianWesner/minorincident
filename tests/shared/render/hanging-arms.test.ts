import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import paths from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { alphaCrowdClips, framesPerClip } from '../../../src/render/characters/crowdClipNames';
import { fitFigure } from '../../../src/render/characters/fitFigure';
import { civilianPoseNames } from '../../../src/render/characters/motion/civilianPoses';
import { hangArms, relaxed, tense, type ArmHang } from '../../../src/render/characters/motion/hangingArms';

function fitted(id: string, look = '') {
  const file = paths[`${id}:lod0${look}` as keyof typeof paths];
  return fitFigure(decodeCivilianBake(Uint8Array.from(gunzipSync(readFileSync('public' + file))).buffer), id);
}

/** Mean way from the shoulders to the hands, over the height of the shoulders: outwards (a T-pose has more than a third) or down. */
function reach({ clip }: ReturnType<typeof fitted>, names: readonly string[], name: string, way: 'out' | 'down' = 'out'): number[] {
  const size = clip.parts.length * 16;
  return [-1, 1].map(k => {
    const at = (part: string) => clip.parts.indexOf(part + (k < 0 ? 'L' : 'R')) * 16;
    let sum = 0;
    for (let f = 0; f < framesPerClip; f++) {
      const row = (names.indexOf(name) * framesPerClip + f) * size;
      const [axis, sign] = way === 'out' ? [14, k] : [13, -1];
      sum += (sign * (clip.matrices[row + at('hand') + axis] - clip.matrices[row + at('arm') + axis])) / clip.matrices[row + at('arm') + 13];
    }
    return sum / framesPerClip;
  });
}

test.each(['lab-tech-a', 'lab-tech-b', 'police-officer', 'national-guard', 'civilian-woman-b', 'civilian-man-a', 'mrs-alvarez', 'depot-clerk'])('the arms of %s hang beside the body', id => {
  const figure = fitted('npc.' + id);
  for (const name of ['idle', 'npc-walk', 'npc-walk-relaxed']) for (const side of reach(figure, civilianPoseNames, name)) expect(side, name).toBeLessThan(0.145);
});

test.each(['inf.alpha-fire', 'inf.alpha-worker'])('%s lets its claws hang', id => {
  for (const side of reach(fitted(id, ':infected'), alphaCrowdClips, 'infected-idle', 'down')) expect(side).toBeGreaterThan(0.2);
});

test.each(['inf.nurse', 'inf.jogger', 'inf.screamer', 'inf.sprinter'])('%s does not stretch its arms sideways', id => {
  for (const side of reach(fitted(id, ':infected'), alphaCrowdClips, 'infected-idle')) expect(side).toBeLessThan(0.24);
});

test.each([
  ['npc.civilian-man-a', '', civilianPoseNames, relaxed, ['swing', 'shoot', 'npc-sit', 'npc-carry', 'crawl']],
  ['inf.nurse', ':infected', alphaCrowdClips, tense, ['swing', 'windup', 'crawl', 'civ-grabbed']],
] satisfies [string, string, readonly string[], ArmHang, string[]][])('%s keeps the rows that place their own hands', (id, look, names, hang, own) => {
  const { clip, geometry } = fitted(id, look);
  const again = Float32Array.from(clip.matrices);
  hangArms(clip, again, geometry, names, hang);
  const size = framesPerClip * clip.parts.length * 16;
  for (const name of own) {
    const from = names.indexOf(name) * size;
    expect(again.subarray(from, from + size), name).toEqual((clip.matrices as Float32Array).subarray(from, from + size));
  }
});
