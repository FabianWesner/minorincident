import { gzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { loadWeave } from '../../../tools/filmpack/loadWeave';

afterEach(() => vi.unstubAllGlobals());

it('reads the matching weave and tolerates missing or damaged packs', async () => {
  const data = new Uint8Array([9, 8, 7, 6]);
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(new Uint8Array(gzipSync(data))))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response('invalid'));
  vi.stubGlobal('fetch', fetch);
  expect(await loadWeave('a1')).toEqual(data);
  expect(fetch).toHaveBeenCalledWith('/film/weave-a1.gz');
  expect(await loadWeave('b2')).toBeUndefined();
  expect(await loadWeave('c3')).toBeUndefined();
});
