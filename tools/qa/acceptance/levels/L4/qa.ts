/** Registers the level's native route, observations, acceptance checks and browser policies as one QA package. */
import { ordinarySnapshot as snapshotPolicy } from '../snapshotPolicy';
import { browserPolicy } from './browserPolicy';
import { vehicleCapture } from './vehicleCapture';
import { evac } from './evac';
import { proveThreat } from './threatProof';
import { tourData } from './tourData';
import { checkpointPolicy } from './checkpointPolicy';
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
import { L4Probe } from './probe';
import { l4Rows } from './rows';
export const qa = {
  snapshot: snapshotPolicy,
  browser: browserPolicy,
  vehicleCapture: vehicleCapture,
  visualCapture: null,
  evac: evac,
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
  fixtureSources: [new URL('./fixturePlan.ts', import.meta.url), new URL('./controlledFixtures.ts', import.meta.url)],
  id: nativePolicy.id,
  native: nativePolicy,
  createProbe: () => new L4Probe(),
  rows: l4Rows,
};
