// Fits the figures of one share of the crowd (see fitted-figures.ts, which bundles this file and runs it in a few threads).
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { gunzipSync, gzipSync } from 'node:zlib';
import { decodeCivilianBake, encodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { fitFigure } from '../../src/render/characters/fitFigure';

export interface FitJob {
  figure: string;
  source: string;
  target: string;
}
for (const { figure, source, target } of workerData as FitJob[]) {
  const baked = decodeCivilianBake(new Uint8Array(gunzipSync(readFileSync(source))).buffer);
  const bytes = gzipSync(encodeCivilianBake({ ...fitFigure(baked, figure), rig: undefined }, true), { level: 9 });
  // Another build may be fitting the same figure: whoever is last puts the same bytes there.
  const part = `${target}.${process.pid}`;
  writeFileSync(part, bytes);
  renameSync(part, target);
  baked.geometry.dispose();
}
parentPort?.postMessage('done');
