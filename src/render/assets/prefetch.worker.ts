import { prefetchLevelAssets, type ViewPrefetch } from './prefetchAssets';

self.onmessage = async ({
  data,
}: MessageEvent<{ level: string; concurrency: number; quality: 'high' | 'low'; extra: ViewPrefetch | null }>) => {
  try {
    await prefetchLevelAssets(data.level, data.concurrency, data.quality, data.extra);
    self.postMessage({ ok: true });
  } catch {
    self.postMessage({ ok: false });
  }
};
