import { prefetchLevelAssets } from './prefetchAssets';
import type { LevelPrefetch } from '../../sim/missions/levelShell';

self.onmessage = async ({
  data,
}: MessageEvent<{ level: string; concurrency: number; quality: 'high' | 'low'; extra: LevelPrefetch | null }>) => {
  try {
    await prefetchLevelAssets(data.level, data.concurrency, data.quality, data.extra);
    self.postMessage({ ok: true });
  } catch {
    self.postMessage({ ok: false });
  }
};
