// Fits the figures of one share of the crowd (see fitted-figures.ts, which bundles this file and runs it in a few threads).
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { gunzipSync, gzipSync } from 'node:zlib';
import { decodeCivilianBake, encodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { fitFigure } from '../../src/render/characters/fitFigure';
import type { PreparedCivilian } from '../../src/render/npc/prepareCivilianGeometry';

export interface FitJob {
  figure: string;
  source: string;
  /** The bake of its nearest detail level, for a coarser one. */
  near: string | undefined;
  target: string;
}
const read = (source: string) => decodeCivilianBake(new Uint8Array(gunzipSync(readFileSync(source))).buffer);
/** The nearest level that was fitted last. */
let nearest: { source: string; fitted: PreparedCivilian } | undefined;
for (const { figure, source, near, target } of workerData as FitJob[]) {
  if (near && nearest?.source !== near) nearest = { source: near, fitted: fitFigure(read(near), figure) };
  const baked = read(source);
  const bytes = gzipSync(encodeCivilianBake({ ...fitFigure(baked, figure, undefined, near ? nearest!.fitted : undefined), rig: undefined }, true), { level: 9 });
  // Another build may be fitting the same figure: whoever is last puts the same bytes there.
  const part = `${target}.${process.pid}`;
  writeFileSync(part, bytes);
  renameSync(part, target);
  baked.geometry.dispose();
}
parentPort?.postMessage('done');
