import { expect, it, vi } from 'vitest';
import { identity, prune, read, remember } from '../../../tools/filmpack/cache';

it('removes earlier formats and makes space for a replacement without counting it twice', () => {
  const entry = (key: string, time: number, bytes: number, version = 'film-2') => ({ key, time, bytes, version });
  const all = [entry('old', 7, 1, 'film-1'), entry('older', 1, 5), entry('recent', 2, 5), entry('same', 3, 4)];
  expect(prune(all, entry('same', 4, 5), 10).sort()).toEqual(['old', 'older']);
});
it('keys prepared geometry by bytes and remains usable without storage', async () => {
  expect(await identity(new Uint8Array([0]).buffer)).not.toEqual(await identity(new Uint8Array([1]).buffer));
  await remember('figure', {}, 10);
  expect(await read('missing')).toBeUndefined();
});

it('a new database needs no read transactions for untouched keys', async () => {
  vi.resetModules();
  const transaction = vi.fn();
  const request = {
    result: { createObjectStore: vi.fn(), transaction },
    onupgradeneeded: () => {},
    onsuccess: () => {},
  };
  vi.stubGlobal('indexedDB', {
    open() {
      queueMicrotask(() => {
        request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  });
  try {
    const cache = await import('../../../tools/filmpack/cache');
    expect(await cache.read('first')).toBeUndefined();
    expect(await cache.read('second')).toBeUndefined();
    expect(transaction).not.toHaveBeenCalled();
    expect(cache.reuse.misses).toBe(2);
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
