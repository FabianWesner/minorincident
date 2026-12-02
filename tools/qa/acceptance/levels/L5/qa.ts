import { ordinarySnapshot as snapshotPolicy } from '../snapshotPolicy';
import { browserPolicy } from './browserPolicy';
import { tourData } from './tourData';
import { ordinaryCheckpoint as checkpointPolicy } from '../checkpointPolicy';
import { stageReceipt } from './stageReceipt';
import { diagnostics } from './diagnostics';
import { targets } from './targets';
import { acceptancePolicy } from './acceptancePolicy';
import { ordinaryWaves as wavePolicy } from '../../../threat/waveHooks';
import { layoutBuildSpecs } from './layoutBuild';
import { tourStops } from './tourStops';
import { reportPolicy } from './reportPolicy';
import { evaluateReceipt } from './evaluateSeeds';
import { nativeRows } from './nativeRows';
/** Registers this level's native route, observations and acceptance rows as one QA package. */
import { nativePolicy } from './native';
import { L5Probe } from './probe';
import { l5Rows } from './rows';
export const qa = {
  snapshot: snapshotPolicy,
  browser: browserPolicy,
  vehicleCapture: null,
  visualCapture: null,
  evac: null,
  proveThreat: () => {},
  livePrefix: null,
  saveFixtures: null,
  overlay: null,
  tourData,
  checkpoint: checkpointPolicy,
  stageReceipt,
  diagnostics,
  acceptanceSession: () => ({}),
  tourBrowser: new URL('./tourBrowser.ts', import.meta.url),
  targets,
  acceptance: acceptancePolicy,
  wave: wavePolicy,
  layoutBuildSpecs,
  tourStops,
  report: reportPolicy,
  evaluate: evaluateReceipt,
  nativeRows,
  fixtureSources: [
    new URL('./edgeFixtures.ts', import.meta.url),
    new URL('./fixturePlan.ts', import.meta.url),
    new URL('./controlledFixtures.ts', import.meta.url),
  ],
  id: nativePolicy.id,
  native: nativePolicy,
  createProbe: () => new L5Probe(),
  rows: l5Rows,
};
