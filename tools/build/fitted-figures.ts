import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { build } from 'esbuild';
import type { Plugin } from 'vite';
import type { FitJob } from './fit-figure.worker';

const list = 'src/assets/civilianBakes.json',
  folder = 'assets/civilians';
const digest = (...data: (string | Uint8Array)[]) => {
  const hash = createHash('sha256');
  for (const part of data) hash.update(part);
  return hash.digest('hex').slice(0, 16);
};
export interface FittedFigures {
  /** Key in civilianBakes.json to the address of the fitted figure. */
  files: Record<string, string>;
  /** That address to the file it is copied from. */
  sources: Map<string, string>;
}

/** Fit every crowd figure with the game's own `fitFigure` and keep the results in `store`, under a name made of the code and
 * the bake that went in. Nothing can go stale and nothing is committed: a changed pose pass, view trait or bake has another
 * name, and is fitted by the next build. */
export async function fitFigures(store: string): Promise<FittedFigures> {
  const { outputFiles } = await build({
    entryPoints: ['tools/build/fit-figure.worker.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    minify: true,
    write: false,
    logLevel: 'warning',
  });
  const code = outputFiles[0].contents,
    home = resolve(store, digest(code));
  mkdirSync(home, { recursive: true });
  const script = join(home, 'fit.mjs');
  writeFileSync(script, code);
  const bakes = JSON.parse(readFileSync(list, 'utf8')) as Record<string, string>;
  const jobs = Object.entries(bakes).map(([key, path]) => {
    const source = join('public', path),
      [figure, lod] = key.split(':'),
      near = lod === 'lod0' ? undefined : join('public', bakes[key.replace(lod, 'lod0')]);
    const made = digest(readFileSync(source), near ? readFileSync(near) : '');
    return { key, figure, source, near, target: join(home, `${key.replaceAll(':', '.')}.${made}.gz`) };
  });
  const missing = jobs.filter(job => !existsSync(job.target));
  if (missing.length) {
    const started = performance.now(),
      // The levels of a figure stay together: they share the poses of the nearest one.
      figures = [...new Set(missing.map(job => job.figure))],
      threads = Math.min(3, availableParallelism(), figures.length);
    await Promise.all(Array.from({ length: threads }, (_, i) => fitShare(script, missing.filter(job => figures.indexOf(job.figure) % threads === i))));
    console.log(`Fitted ${missing.length} of ${jobs.length} crowd figures in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }
  prune(store, home);
  const files: Record<string, string> = {},
    sources = new Map<string, string>();
  for (const { key, target } of jobs) {
    const path = `${folder}/${key.replaceAll(':', '.')}.${digest(readFileSync(target))}.bin.gz`;
    files[key] = '/' + path;
    sources.set(path, target);
  }
  return { files, sources };
}
function fitShare(script: string, jobs: FitJob[]): Promise<void> {
  return new Promise((done, fail) => {
    const worker = new Worker(script, { workerData: jobs });
    worker.once('message', () => done());
    worker.once('error', fail);
    worker.once('exit', code => code && fail(new Error(`Fitting the crowd stopped with ${code}`)));
  });
}
/** Two older versions of the code stay, for the other branches on this machine. One takes about 100 MB. */
function prune(store: string, home: string): void {
  const now = new Date();
  utimesSync(home, now, now);
  const versions = readdirSync(store)
    .map(name => join(store, name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const old of versions.slice(3)) rmSync(old, { recursive: true, force: true });
}

/** A build ships the fitted figures in place of the raw bakes. The dev server and the tests keep the raw ones, which the bake
 * worker fits with the same function. `names` also goes into the worker build, where the list is read. */
export function fittedFigures(store: string): { names: Plugin; files: Plugin } {
  let fitted: Promise<FittedFigures> | undefined;
  const ready = () => (fitted ??= fitFigures(store));
  let outDir = 'dist';
  return {
    names: {
      name: 'mi:fitted-figure-names',
      apply: 'build',
      enforce: 'pre',
      async load(id) {
        return id.split('?')[0].endsWith(list) ? JSON.stringify((await ready()).files) : null;
      },
    },
    files: {
      name: 'mi:fitted-figures',
      apply: 'build',
      configResolved(config) {
        outDir = config.build.outDir;
      },
      async closeBundle(error) {
        if (error) return;
        const { sources } = await ready(),
          target = resolve(outDir, folder);
        rmSync(target, { recursive: true, force: true });
        mkdirSync(target, { recursive: true });
        for (const [path, source] of sources) writeFileSync(resolve(outDir, path), readFileSync(source));
      },
    },
  };
}
