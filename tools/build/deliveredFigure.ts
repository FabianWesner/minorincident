import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import bakes from '../../src/assets/civilianBakes.json' with { type: 'json' };
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { fitFigure } from '../../src/render/characters/fitFigure';
import type { PreparedCivilian } from '../../src/render/npc/prepareCivilianGeometry';

const files = bakes as Record<string, string>;
/** One detail level of a crowd figure as a build ships it: the coarser levels take their poses from the nearest one. */
export function deliveredFigure(id: string, lod: string, near = lod === 'lod0' ? undefined : deliveredFigure(id, 'lod0')): PreparedCivilian {
  const bytes = gunzipSync(readFileSync('public' + (files[`${id}:${lod}:infected`] ?? files[`${id}:${lod}`])));
  return fitFigure(decodeCivilianBake(Uint8Array.from(bytes).buffer), id, undefined, near);
}
