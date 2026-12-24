import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

interface Picture {
  data: Uint8Array;
  width: number;
  height: number;
}
/** Node cannot read WebP; the pinned Playwright brings its own decoder. */
const { utils } = createRequire(import.meta.url)(join(process.cwd(), 'node_modules/playwright-core/lib/coreBundle.js')) as {
  utils: { decodeWebp(bytes: Uint8Array): Picture };
};

export function readWebp(path: string) {
  const { data, width, height } = utils.decodeWebp(readFileSync(path));
  return {
    /** Red, green, blue and the region label (alpha) at a texture coordinate of a drawn vertex, 0..255. */
    at(u: number, v: number): readonly [number, number, number, number] {
      const x = Math.min(width - 1, Math.max(0, Math.floor(u * width))),
        y = Math.min(height - 1, Math.max(0, Math.floor(v * height))),
        i = (y * width + x) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]];
    },
  };
}
