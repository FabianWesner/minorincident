/** Typed links between Scene Lab actor controls, frame probes and report assembly. */
import type { LabActors } from './LabActors';
import type { LabControls } from './LabControls';
import type { LabSampling } from './LabSampling';
import type { LabPoses } from './LabPoses';
import type { LabGrounding } from './LabGrounding';
import type { LabClipping } from './LabClipping';
import type { LabReports } from './LabReports';
/** Links between fixture control, sampling and reporting. */
export interface LabServices {
  actors: LabActors;
  controls: LabControls;
  sampling: LabSampling;
  poses: LabPoses;
  grounding: LabGrounding;
  clipping: LabClipping;
  reports: LabReports;
}
