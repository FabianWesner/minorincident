import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { levelQaPackages } from './acceptance/levels/registry';
import { prepareStop, readyFrame } from './tour-browser';
import type { TourStop } from './tour-types';
export { prepareStop, readyFrame } from './tour-browser';
export type { TourStop, Finding } from './tour-types';
export const tour: TourStop[] = levelQaPackages().flatMap(qa => qa.tourStops);
/** Bundle the level policies with their helpers before injecting them into a snapshot's page. */
export async function tourBrowserScript(): Promise<string> {
  const packages = levelQaPackages();
  const imports = packages.map((qa, i) => `import {tourPolicy as p${i}} from ${JSON.stringify(fileURLToPath(qa.tourBrowser))};`).join('\n');
  const result = await build({
    stdin: {
      contents: `${imports}\nimport {prepareStop,readyFrame} from ${JSON.stringify(fileURLToPath(new URL('./tour-browser.ts', import.meta.url)))};\nconst policies=[${packages.map((_, i) => `p${i}`).join(',')}];\nwindow.__qaTour={prepareStop:args=>prepareStop(args,policies),readyFrame:args=>readyFrame(args,policies)};`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
  });
  return result.outputFiles[0].text;
}
declare global {
  interface Window {
    __qaTour: {
      prepareStop(args: Parameters<typeof prepareStop>[0]): ReturnType<typeof prepareStop>;
      readyFrame(args: Parameters<typeof readyFrame>[0]): ReturnType<typeof readyFrame>;
    };
  }
}
