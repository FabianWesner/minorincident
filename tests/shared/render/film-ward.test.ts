import { BufferGeometry, Float32BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { paletteTokens } from '../../../src/data/palette';
import { wardEnds } from '../../../src/render/district/wardEnds';

test('both ends of a ward get teal markings, leaving the door stripes and canvas alone', () => {
  const g = new BufferGeometry();
  const red = paletteTokens.indexOf('survivorRed');
  const teal = paletteTokens.indexOf('tealDark');
  const canvas = paletteTokens.indexOf('apronSage');
  g.setAttribute('position', new Float32BufferAttribute([0, 1, -3.7, 0, 1, 3.7, 4, 1, 0.5, 0, 1, 3.7], 3));
  g.setAttribute('_palette', new Float32BufferAttribute([red, red, red, canvas], 1));
  wardEnds(g);
  expect([...g.attributes._palette.array]).toEqual([teal, teal, red, canvas]);
});
