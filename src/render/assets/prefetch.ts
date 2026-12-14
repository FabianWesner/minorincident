import type { LevelId } from '../../sim/level/level';
import { prefetchLevelAssets, type ViewPrefetch } from './prefetchAssets';
import { levelPackage } from '../../sim/level/levelRegistry';
import { levelConfig } from '../../presentation/levelPresentation';

const started = new Set<string>();
/** Warm the same HTTP assets off the gameplay thread, with bounded request concurrency. */
export async function prefetchLevel(level: LevelId, concurrency = 4, quality: 'high' | 'low' = 'high'): Promise<void> {
  const key = `${level}:${quality}`;
  if (started.has(key)) return;
  started.add(key);
  try {
    // The level's own asset list (plain data, posted to the worker): the worker never loads level code.
    const pkg = levelPackage(level);
    const own = pkg?.prefetch?.();
    const extra: ViewPrefetch = {
      ...own,
      modelAssets: levelConfig(pkg).district.modelAssets,
      assets: (own?.assets ?? []).map(({ assetId, decay }) => ({ assetId, decay })),
    };
    if (typeof document !== 'undefined' && typeof Worker !== 'undefined') {
      // A level may warm the next one during play (a ride). JSON parsing and response consumption
      // must not compete with that frame on the main thread.
      const worker = new Worker(new URL('./prefetch.worker.ts', import.meta.url), { type: 'module' });
      try {
        await new Promise<void>((resolve, reject) => {
          worker.onmessage = ({ data }: MessageEvent<{ ok: boolean }>) => (data.ok ? resolve() : reject(new Error('Prefetch failed')));
          worker.onerror = error => reject(error);
          worker.postMessage({ level, concurrency, quality, extra });
        });
      } finally {
        worker.terminate();
      }
    } else await prefetchLevelAssets(level, concurrency, quality, extra);
  } catch {
    started.delete(key); /* best effort: allow another attempt after failure */
  }
}
