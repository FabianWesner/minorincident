/** Registers the level's native route, observations, acceptance checks and browser policies as one QA package. */
import { snapshotPolicy } from './snapshotPolicy';
import { browserPolicy } from './browserPolicy';
import { visualCapture } from './visualCapture';
import { evac } from './evac';
import { proveThreat } from './threatProof';
import { saveFixtures } from './saveFixtures';
import { overlay } from './overlay';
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
import { L8Probe } from './probe';
import { l8Rows } from './rows';
export const qa = {
  snapshot: snapshotPolicy,
  browser: browserPolicy,
  vehicleCapture: null,
  visualCapture: visualCapture,
  evac: evac,
  proveThreat: proveThreat,
  livePrefix: null,
  saveFixtures: saveFixtures,
  overlay: overlay,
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
  fixtureSources: [new URL('./fixturePlan.ts', import.meta.url)],
  id: nativePolicy.id,
  native: nativePolicy,
  createProbe: () => new L8Probe(),
  rows: l8Rows,
};
