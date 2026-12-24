/** Links from infected crowd batch and figure services back to their frame coordinator. */
import type { CrowdBatches } from './CrowdBatches';
import type { CrowdMaterials } from './CrowdMaterials';
import type { CrowdFigures } from './CrowdFigures';
import type { FigureClips } from './FigureClips';
import type { CrowdView } from '../CrowdView';
export interface CrowdServices {
  batches: CrowdBatches;
  materials: CrowdMaterials;
  figures: CrowdFigures;
  clips: FigureClips;
  requestBatch: CrowdView['requestBatch'];
  figureKey: CrowdView['figureKey'];
  corpsePosition: CrowdView['corpsePosition'];
  flashStrength: CrowdView['flashStrength'];
  limbPosition: CrowdView['limbPosition'];
}
