/** Owns special district authoring inputs and retained layout build order for this level. */
import { layoutSpec, type LayoutBuildSpec } from '../layoutBuild';
export const layoutBuildSpecs: LayoutBuildSpec[] = [
  layoutSpec('D-RES', 0, { legacyCanopy: true, dressingFiles: ['tools/blender/sslib/l1_dressing.py'] }),
  layoutSpec('D-MAIN', 1, { dressingFiles: ['tools/blender/sslib/l1_dressing.py'] }),
  layoutSpec('D-SHOP', 3, { legacyCanopy: true, dressingFiles: ['tools/blender/sslib/l1_dressing.py'] }),
  layoutSpec('D-SCHOOL', 2, { legacyCanopy: true }),
  layoutSpec('D-GROVE', 8),
];
