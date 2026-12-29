import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../../src/levels/audio';
import { audioCategories, categoryDuration, proceduralBanks } from '../../src/data/audioCues';

/** Seconds in an m4a file's movie header. */
function m4aSeconds(path: string): number {
  const bytes = readFileSync(path),
    at = bytes.indexOf('mvhd') + 4,
    long = bytes[at] === 1;
  return long ? Number(bytes.readBigUInt64BE(at + 24)) / bytes.readUInt32BE(at + 20) : bytes.readUInt32BE(at + 16) / bytes.readUInt32BE(at + 12);
}

/**
 * A cue added in front of others moves every later one. Without a rebuild of the bank the game then plays the wrong
 * recording, or silence, under the right caption (the ambience bank was 6 s out after the zoo bed was added).
 */
// music-L6 keeps its four original stems; its only cue is the excerpt at the start (cure.recording).
const banks = audioCategories.filter(category => !proceduralBanks.has(category) && category !== 'music-L6');
describe('sound banks match the cue list', () => {
  it.each(banks)('%s is as long as its cues need', category => {
    expect(Math.abs(m4aSeconds(`public/assets/audio/${category}.m4a`) - categoryDuration(category))).toBeLessThan(0.1);
  });
});
