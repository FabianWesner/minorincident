/** Registers the level's native route, observations, acceptance checks and browser policies as one QA package. */
import { ordinarySnapshot as snapshotPolicy } from '../snapshotPolicy';
import { browserPolicy } from './browserPolicy';
import { proveThreat } from './threatProof';
import { tourData } from './tourData';
import { ordinaryCheckpoint as checkpointPolicy } from '../checkpointPolicy';
import { ordinaryStageReceipt as stageReceipt } from '../stageReceipt';
import { diagnostics } from './diagnostics';
import { targets } from './targets';
import { acceptancePolicy } from './acceptancePolicy';
import { wavePolicy } from './waves';
import { layoutBuildSpecs } from './layoutBuild';
import { tourStops } from './tourStops';
import { reportPolicy } from './reportPolicy';
import { ordinaryEvaluation as evaluateReceipt } from '../evaluationPolicy';
import { nativeRows } from './nativeRows';
import { nativePolicy } from './native';
import { L6Probe } from './probe';
import { l6Rows } from './rows';
export const qa = {
  snapshot: snapshotPolicy,
  browser: browserPolicy,
  vehicleCapture: null,
  visualCapture: null,
  evac: null,
  proveThreat: proveThreat,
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
  createProbe: () => new L6Probe(),
  rows: l6Rows,
};
