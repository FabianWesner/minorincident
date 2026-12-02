/** Registers the level's native route, observations, acceptance checks and browser policies as one QA package. */
import { snapshotPolicy } from './snapshotPolicy';
import { browserPolicy } from './browserPolicy';
import { saveFixtures } from './saveFixtures';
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
import { L10Probe } from './probe';
import { l10Rows } from './rows';
export const qa = {
  snapshot: snapshotPolicy,
  browser: browserPolicy,
  vehicleCapture: null,
  visualCapture: null,
  evac: null,
  proveThreat: () => {},
  livePrefix: null,
  saveFixtures: saveFixtures,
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
    new URL('./finaleFixtures.ts', import.meta.url),
    new URL('./edgeFixtures.ts', import.meta.url),
    new URL('./controlledFixtures.ts', import.meta.url),
    new URL('./fixturePlan.ts', import.meta.url),
  ],
  id: nativePolicy.id,
  native: nativePolicy,
  createProbe: () => new L10Probe(),
  rows: l10Rows,
};
